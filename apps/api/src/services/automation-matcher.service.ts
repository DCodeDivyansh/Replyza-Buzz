import { prisma } from "@replyza/database";
import {
  matchCommentKeywords,
  matchesScheduledMediaFilters,
} from "@replyza/shared";
import { features } from "../config/features";
import { enqueueAutomationExecution } from "../queues/automation.queue";
import { cancelBindingPollJob } from "../queues/schedule-binding.queue";
import { decryptToken } from "../utils/token-encryption";
import { metaGraphService } from "./meta-graph.service";
import { logger } from "../utils/logger";
import {
  classifyCommentIntent,
  extractRequestedProductIndex,
  isSpamComment,
} from "./comment-intent.service";
import { detectCommentLanguage } from "./language-detect.service";

interface MatchAutomationInput {
  instagramAccountId: string;
  mediaId: string;
  commentText: string;
}

function isDuplicateError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

/**
 * Deterministic automation precedence:
 * 1. Media-specific ACTIVE automation matching the comment beats all-media.
 * 2. All-media ACTIVE automation (mediaId IS NULL) matching the comment.
 * 3. Oldest active (createdAt ASC) wins; at most one automation fires per comment.
 */
export async function findMatchingAutomation(input: MatchAutomationInput) {
  const candidates = await prisma.automation.findMany({
    where: {
      instagramAccountId: input.instagramAccountId,
      status: "ACTIVE",
      OR: [
        { mediaId: input.mediaId },
        { mediaId: null, targetMode: "ALL_POSTS" },
      ],
    },
    orderBy: [{ createdAt: "asc" }],
  });

  // Sort media-specific before all-media while preserving createdAt ASC order
  candidates.sort((a, b) => {
    const aSpec = a.mediaId !== null ? 0 : 1;
    const bSpec = b.mediaId !== null ? 0 : 1;
    if (aSpec !== bSpec) return aSpec - bSpec;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  for (const automation of candidates) {
    const mode =
      automation.triggerType === "ANY_COMMENT"
        ? "ANY"
        : automation.keywordMatchMode;
    const result = matchCommentKeywords(
      input.commentText,
      mode,
      automation.keywords,
      automation.keywordMatchLogic
    );
    if (result.matched) {
      return automation;
    }
  }

  return null;
}

export interface PrefetchedWebhookEvent {
  id: string;
  platform?: "INSTAGRAM" | "FACEBOOK";
  instagramAccountId: string | null;
  facebookPageId?: string | null;
  mediaId: string;
  commenterInstagramId: string;
  commentText: string;
  triggerSurface?:
    | "POST_REEL_COMMENT"
    | "STORY_REPLY"
    | "LIVE_COMMENT"
    | "AD_COMMENT"
    | "DIRECT_DM";
}

/**
 * Lazily binds a SCHEDULED_TIME or NEXT_POST automation when the first comment
 * webhook arrives for a newly published post before the poller runs.
 */
async function tryLazyBindForMedia(
  instagramAccountId: string,
  mediaId: string
): Promise<void> {
  const activeForMedia = await prisma.automation.findFirst({
    where: {
      instagramAccountId,
      status: "ACTIVE",
      OR: [{ mediaId }, { mediaId: null, targetMode: "ALL_POSTS" }],
    },
    select: { id: true },
  });

  if (activeForMedia) {
    return;
  }

  const now = new Date();
  const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);

  const bindableCandidates = await prisma.automation.findMany({
    where: {
      instagramAccountId,
      mediaId: null,
      OR: [
        {
          status: "SCHEDULED",
          targetMode: "SCHEDULED_TIME",
          scheduledActivateAt: { lte: fiveMinutesFromNow },
          AND: [
            {
              OR: [
                { bindingWindowEndAt: null },
                { bindingWindowEndAt: { gte: now } },
              ],
            },
          ],
        },
        {
          status: "ACTIVE",
          targetMode: "NEXT_POST",
        },
      ],
    },
    orderBy: [{ createdAt: "asc" }],
  });

  if (bindableCandidates.length === 0) {
    return;
  }

  const account = await prisma.instagramAccount.findUnique({
    where: { id: instagramAccountId },
    select: {
      encryptedAccessToken: true,
      status: true,
    },
  });

  if (!account || account.status === "NEEDS_RECONNECT") {
    return;
  }

  let accessToken: string;
  try {
    accessToken = decryptToken(account.encryptedAccessToken);
  } catch {
    return;
  }

  let mediaItem;
  try {
    mediaItem = await metaGraphService.getMediaItem(mediaId, accessToken);
  } catch (err) {
    logger.warn(
      { instagramAccountId, mediaId, err: err instanceof Error ? err.message : "unknown" },
      "Lazy-binding media metadata fetch failed"
    );
    return;
  }

  for (const candidate of bindableCandidates) {
    if (!matchesScheduledMediaFilters(mediaItem, candidate, now)) {
      continue;
    }

    const resolvedMediaType =
      mediaItem.media_product_type === "REELS"
        ? "REELS"
        : (mediaItem.media_type ?? null);

    const bound = await prisma.automation.updateMany({
      where: {
        id: candidate.id,
        status: candidate.status,
        mediaId: null,
      },
      data: {
        mediaId,
        mediaPermalink: mediaItem.permalink ?? null,
        mediaType: resolvedMediaType,
        boundMediaId: mediaId,
        boundMediaUrl: mediaItem.permalink ?? null,
        boundThumbnailUrl: mediaItem.thumbnail_url ?? mediaItem.media_url ?? null,
        boundAt: now,
        bindingStatus: "BOUND",
        bindingError: null,
        status: "ACTIVE",
      },
    });

    if (bound.count === 1) {
      logger.info(
        { automationId: candidate.id, mediaId, targetMode: candidate.targetMode },
        "Lazily bound scheduled/next-post automation from incoming comment webhook"
      );
      await prisma.ownerAlert.updateMany({
        where: {
          automationId: candidate.id,
          type: "BINDING_FAILED",
          resolvedAt: null,
        },
        data: {
          resolvedAt: now,
          isRead: true,
        },
      }).catch(() => {});
      await cancelBindingPollJob(candidate.id).catch(() => {});
      break;
    }
  }
}

export async function matchAndQueueAutomation(
  webhookEventId: string,
  prefetchedEvent?: PrefetchedWebhookEvent
) {
  const resolvedEvent =
    prefetchedEvent ??
    (await prisma.webhookEvent.findUnique({
      where: { id: webhookEventId },
      select: {
        id: true,
        platform: true,
        instagramAccountId: true,
        facebookPageId: true,
        mediaId: true,
        commenterInstagramId: true,
        commentText: true,
      },
    }));

  if (!resolvedEvent) {
    throw new Error(`Webhook event not found: ${webhookEventId}`);
  }

  const eventPlatform: "INSTAGRAM" | "FACEBOOK" =
    resolvedEvent.platform === "FACEBOOK" ? "FACEBOOK" : "INSTAGRAM";
  const eventFacebookPageId: string | null = resolvedEvent.facebookPageId ?? null;

  if (eventPlatform === "INSTAGRAM" && resolvedEvent.instagramAccountId) {
    await tryLazyBindForMedia(
      resolvedEvent.instagramAccountId,
      resolvedEvent.mediaId
    );
  }

  let isFreshExecution = false;
  const txResult = await prisma.$transaction(async (tx) => {
    const event = resolvedEvent;

    if (!event) {
      throw new Error(`Webhook event not found: ${webhookEventId}`);
    }

    // An existing execution always takes precedence over a new match.
    let execution = await tx.automationExecution.findUnique({
      where: { webhookEventId: event.id },
      select: {
        id: true,
        automationId: true,
        status: true,
      },
    });

    if (!execution) {
      const surface = (
        "triggerSurface" in event && typeof event.triggerSurface === "string"
          ? event.triggerSurface
          : "POST_REEL_COMMENT"
      ) as
        | "POST_REEL_COMMENT"
        | "STORY_REPLY"
        | "LIVE_COMMENT"
        | "AD_COMMENT"
        | "DIRECT_DM";
      const candidates = await tx.automation.findMany({
        where: {
          platform: eventPlatform,
          ...(eventPlatform === "FACEBOOK"
            ? { facebookPageId: eventFacebookPageId }
            : { instagramAccountId: event.instagramAccountId }),
          status: "ACTIVE",
          triggerSurfaces: { has: surface },
          OR: [
            { mediaId: event.mediaId },
            { mediaId: null, targetMode: "ALL_POSTS" },
            ...(surface === "STORY_REPLY" || surface === "DIRECT_DM" || surface === "LIVE_COMMENT"
              ? [{ targetMode: "SPECIFIC_POST" as const }]
              : []),
          ],
        },
        include: {
          products: {
            select: { id: true },
            orderBy: { sortOrder: "asc" },
          },
        },
        orderBy: [{ createdAt: "asc" }],
      });

      candidates.sort((a, b) => {
        const aSpec = a.mediaId !== null ? 0 : 1;
        const bSpec = b.mediaId !== null ? 0 : 1;
        if (aSpec !== bSpec) return aSpec - bSpec;
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

      let matchedAutomation: (typeof candidates)[number] | null = null;
      let ambiguousCandidate: { automationId: string; reason: string } | null = null;
      const spamCheck = isSpamComment(event.commentText);

      for (const automation of candidates) {
        if (automation.spamFilterEnabled && spamCheck.isSpam) {
          if (!ambiguousCandidate) {
            ambiguousCandidate = {
              automationId: automation.id,
              reason: `SPAM_DETECTED: ${spamCheck.reason ?? "Spam"}`,
            };
          }
          continue;
        }

        if (automation.triggerType === "ANY_COMMENT") {
          matchedAutomation = automation;
          break;
        }

        const intentRes = classifyCommentIntent(event.commentText, {
          keywords: automation.keywords,
          keywordMatchMode: automation.keywordMatchMode,
          keywordMatchLogic: automation.keywordMatchLogic,
          intentDetectionEnabled: automation.intentDetectionEnabled,
          customIntentPhrases: automation.customIntentPhrases,
          excludedPhrases: automation.excludedPhrases,
        });

        if (intentRes.outcome === "MATCH") {
          matchedAutomation = automation;
          break;
        }

        if (intentRes.outcome === "AMBIGUOUS" && !ambiguousCandidate) {
          ambiguousCandidate = {
            automationId: automation.id,
            reason: intentRes.reason,
          };
          continue;
        }

        // Fallback to shared keyword matcher for any custom keyword edge cases
        const res = matchCommentKeywords(
          event.commentText,
          automation.keywordMatchMode,
          automation.keywords,
          automation.keywordMatchLogic
        );
        if (res.matched) {
          matchedAutomation = automation;
          break;
        }
      }

      if (!matchedAutomation && ambiguousCandidate) {
        const weMeta = await tx.webhookEvent.findUnique({
          where: { id: event.id },
          select: { commentId: true, commenterUsername: true },
        });
        const resolvedCommentId = weMeta?.commentId ?? event.id;
        if (eventPlatform === "FACEBOOK" && eventFacebookPageId) {
          await tx.flaggedComment.upsert({
            where: {
              facebookPageId_commentId: {
                facebookPageId: eventFacebookPageId,
                commentId: resolvedCommentId,
              },
            },
            create: {
              platform: "FACEBOOK",
              automationId: ambiguousCandidate.automationId,
              facebookPageId: eventFacebookPageId,
              commentId: resolvedCommentId,
              commenterInstagramId: event.commenterInstagramId,
              commenterHandle: weMeta?.commenterUsername ?? null,
              commentText: event.commentText,
              reason: ambiguousCandidate.reason,
              status: "PENDING",
            },
            update: {},
          });
        } else if (event.instagramAccountId) {
          await tx.flaggedComment.upsert({
            where: {
              instagramAccountId_commentId: {
                instagramAccountId: event.instagramAccountId,
                commentId: resolvedCommentId,
              },
            },
            create: {
              platform: "INSTAGRAM",
              automationId: ambiguousCandidate.automationId,
              instagramAccountId: event.instagramAccountId,
              commentId: resolvedCommentId,
              commenterInstagramId: event.commenterInstagramId,
              commenterHandle: weMeta?.commenterUsername ?? null,
              commentText: event.commentText,
              reason: ambiguousCandidate.reason,
              status: "PENDING",
            },
            update: {},
          });
        }

        await tx.webhookEvent.update({
          where: { id: event.id },
          data: {
            status: "PROCESSED",
            processedAt: new Date(),
          },
        });

        return { matched: false as const, flagged: true as const };
      }

      if (!matchedAutomation) {
        await tx.webhookEvent.update({
          where: { id: event.id },
          data: {
            status: "PROCESSED",
            processedAt: new Date(),
          },
        });

        return { matched: false as const };
      }

      const requestedProductIndex =
        matchedAutomation.products.length > 1 &&
        (matchedAutomation.carouselChoiceMode === "COMMENT_NUMBER_OR_ASK" ||
          matchedAutomation.carouselChoiceMode === "ASK_IN_DM")
          ? extractRequestedProductIndex(
              event.commentText,
              matchedAutomation.products.length
            )
          : null;

      // Per-user cooldown check per automation
      if (matchedAutomation.cooldownSeconds > 0) {
        const cutoff = new Date(
          Date.now() - matchedAutomation.cooldownSeconds * 1000
        );
        const recent = await tx.automationExecution.findFirst({
          where: {
            automationId: matchedAutomation.id,
            commenterIgsid: event.commenterInstagramId,
            createdAt: { gte: cutoff },
          },
          select: { id: true },
        });

        if (recent) {
          await tx.webhookEvent.update({
            where: { id: event.id },
            data: {
              status: "PROCESSED",
              processedAt: new Date(),
            },
          });
          return { matched: false as const, cooledDown: true as const };
        }
      }

      const detectedLanguage = detectCommentLanguage(event.commentText);

      try {
        execution = await tx.automationExecution.create({
          data: {
            platform: eventPlatform,
            facebookPageId: eventFacebookPageId,
            automationId: matchedAutomation.id,
            webhookEventId: event.id,
            commenterIgsid: event.commenterInstagramId,
            requestedProductIndex,
            triggerSurface: surface,
            detectedLanguage,
            commentReceivedAt: new Date(),
            status: "PENDING",
          },
          select: {
            id: true,
            automationId: true,
            status: true,
          },
        });
        isFreshExecution = true;
      } catch (error) {
        if (!isDuplicateError(error)) {
          throw error;
        }

        execution = await tx.automationExecution.findUnique({
          where: { webhookEventId: event.id },
          select: {
            id: true,
            automationId: true,
            status: true,
          },
        });

        if (!execution) {
          throw new Error(
            `Execution could not be retrieved for webhook event: ${event.id}`
          );
        }
      }
    }

    if (
      execution.status === "COMPLETED" ||
      execution.status === "FAILED" ||
      execution.status === "PROCESSING" ||
      execution.status === "CANCELLED"
    ) {
      return {
        matched: true as const,
        terminalOrActive: true as const,
        execution,
      };
    }

    // Ensure independent DeliveryAction rows exist for PUBLIC_REPLY and HOOK_DM
    await tx.deliveryAction.createMany({
      data: [
        {
          executionId: execution.id,
          actionType: "PUBLIC_REPLY",
          status: "PENDING",
        },
        {
          executionId: execution.id,
          actionType: "HOOK_DM",
          status: "PENDING",
        },
      ],
      skipDuplicates: true,
    });

    const outboxJobs: Array<{
      id: string;
      actionType?: "PUBLIC_REPLY" | "HOOK_DM";
    }> = [];

    if (features.INDEPENDENT_ACTIONS) {
      for (const actionType of ["PUBLIC_REPLY", "HOOK_DM"] as const) {
        const ob = await tx.outboxEvent.upsert({
          where: {
            eventType_aggregateId: {
              eventType: "AUTOMATION_ACTION",
              aggregateId: `${execution.id}:${actionType}`,
            },
          },
          create: {
            eventType: "AUTOMATION_ACTION",
            aggregateId: `${execution.id}:${actionType}`,
            payload: {
              executionId: execution.id,
              automationId: execution.automationId,
              webhookEventId: event.id,
              actionType,
            },
            status: "PENDING",
          },
          update: {},
          select: { id: true },
        });
        outboxJobs.push({ id: ob.id, actionType });
      }
    } else {
      const ob = await tx.outboxEvent.upsert({
        where: {
          eventType_aggregateId: {
            eventType: "AUTOMATION_EXECUTION",
            aggregateId: execution.id,
          },
        },
        create: {
          eventType: "AUTOMATION_EXECUTION",
          aggregateId: execution.id,
          payload: {
            executionId: execution.id,
            automationId: execution.automationId,
            webhookEventId: event.id,
          },
          status: "PENDING",
        },
        update: {},
        select: { id: true },
      });
      outboxJobs.push({ id: ob.id });
    }

    return {
      matched: true as const,
      terminalOrActive: false as const,
      execution,
      outboxJobs,
      eventId: event.id,
    };
  });

  if (!txResult.matched) {
    return { matched: false, queued: false };
  }

  if (txResult.terminalOrActive) {
    return {
      matched: true,
      queued: false,
      executionId: txResult.execution.id,
      executionStatus: txResult.execution.status,
    };
  }

  // Dispatch independent action jobs in parallel; if Redis is unavailable,
  // OutboxEvent records remain PENDING for background recovery.
  let anyQueued = false;
  await Promise.allSettled(
    txResult.outboxJobs.map(async (job) => {
      try {
        const queueResult = await enqueueAutomationExecution(
          {
            executionId: txResult.execution.id,
            automationId: txResult.execution.automationId,
            webhookEventId: txResult.eventId,
            actionType: job.actionType,
          },
          { skipExistingCheck: isFreshExecution }
        );
        if (queueResult === "QUEUED") {
          anyQueued = true;
        }
        await prisma.outboxEvent.updateMany({
          where: { id: job.id, status: "PENDING" },
          data: {
            status: "DISPATCHED",
            dispatchedAt: new Date(),
            lastError: null,
          },
        });
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : "Redis enqueue failed";
        logger.warn(
          {
            executionId: txResult.execution.id,
            outboxId: job.id,
            actionType: job.actionType,
            err: errMsg,
          },
          "Immediate BullMQ dispatch failed; OutboxEvent preserved for recovery"
        );
        await prisma.outboxEvent
          .updateMany({
            where: { id: job.id, status: "PENDING" },
            data: {
              attempts: { increment: 1 },
              lastError: errMsg,
              nextAttemptAt: new Date(Date.now() + 5_000),
            },
          })
          .catch(() => {});
      }
    })
  );

  return {
    matched: true,
    queued: anyQueued,
    executionId: txResult.execution.id,
    executionStatus: txResult.execution.status,
  };
}
