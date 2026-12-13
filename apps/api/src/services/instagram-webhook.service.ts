import { createHash } from "node:crypto";
import { prisma } from "@replyza/database";
import {
  matchCommentKeywords,
  verifyFollowCheckPayload,
} from "@replyza/shared";
import { env } from "../config/env";
import { features } from "../config/features";
import { matchAndQueueAutomation } from "./automation-matcher.service";
import { redisConnection } from "../queues/automation.queue";
import { enqueueFollowCheck } from "../queues/follow-check.queue";
import { logger } from "../utils/logger";
import { isValidUuid } from "../utils/uuid";
import { decryptToken } from "../utils/token-encryption";
import { metaGraphService } from "./meta-graph.service";
import { matchProductFaq, type ProductFaqData } from "./faq-matcher.service";

type UnknownRecord = Record<string, unknown>;

export type WebhookTriggerSurface =
  | "POST_REEL_COMMENT"
  | "STORY_REPLY"
  | "LIVE_COMMENT"
  | "AD_COMMENT"
  | "DIRECT_DM";

export function detectMessagingSurface(rawMsg: UnknownRecord): WebhookTriggerSurface {
  const msgObj = isRecord(rawMsg.message) ? rawMsg.message : null;
  if (msgObj && isRecord(msgObj.reply_to) && isRecord(msgObj.reply_to.story)) {
    return "STORY_REPLY";
  }
  return "DIRECT_DM";
}

export function detectCommentChangeSurface(
  field: string,
  value: UnknownRecord
): WebhookTriggerSurface {
  if (field === "live_comments") return "LIVE_COMMENT";
  if (isNonEmptyString(value.ad_id) || isRecord(value.ad)) return "AD_COMMENT";
  return "POST_REEL_COMMENT";
}

function isRecord(value: unknown): value is UnknownRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function maskIgsid(igsid: string): string {
  if (igsid.length <= 8) return "***";
  return `${igsid.slice(0, 4)}...${igsid.slice(-4)}`;
}

const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000;

function isDuplicateError(error: unknown): boolean {
  return isRecord(error) && error.code === "P2002";
}

async function tryFastPathDedupe(key: string): Promise<boolean> {
  try {
    const res = await redisConnection.set(key, "1", "EX", 300, "NX");
    return res === "OK";
  } catch {
    // Redis unavailable — fall back seamlessly to authoritative PostgreSQL unique constraints
    return true;
  }
}

export async function persistInstagramCommentEvents(
  payload: UnknownRecord
): Promise<{ saved: number; duplicates: number; ignored: number }> {
  if (payload.object !== "instagram" || !Array.isArray(payload.entry)) {
    return { saved: 0, duplicates: 0, ignored: 1 };
  }

  let saved = 0;
  let duplicates = 0;
  let ignored = 0;

  for (const rawEntry of payload.entry) {
    if (!isRecord(rawEntry) || !isNonEmptyString(rawEntry.id)) {
      ignored++;
      continue;
    }

    const entryInstagramUserId = rawEntry.id;

    const instagramAccount = await prisma.instagramAccount.findUnique({
      where: { instagramUserId: entryInstagramUserId },
      select: { id: true, userId: true, encryptedAccessToken: true },
    });

    if (!instagramAccount) {
      logger.warn(
        {
          entryId: entryInstagramUserId,
          doc: "https://developers.facebook.com/documentation/instagram-platform/webhooks",
        },
        "Received webhook for unknown or disconnected Instagram account"
      );
      ignored++;
      continue;
    }

    // 1. Process messaging events (Quick Reply taps, Postbacks, text-fallback consent, DM-me fallback)
    if (Array.isArray(rawEntry.messaging)) {
      for (const rawMsg of rawEntry.messaging) {
        if (!isRecord(rawMsg)) {
          ignored++;
          continue;
        }

        const msgObj = isRecord(rawMsg.message) ? rawMsg.message : null;
        // Filter echo messages sent by our own Instagram account (prevent DM loops)
        if (msgObj && msgObj.is_echo === true) {
          ignored++;
          continue;
        }

        // Handle Meta delivery / read receipts for funnel analytics
        if (isRecord(rawMsg.delivery)) {
          const mids = Array.isArray(rawMsg.delivery.mids)
            ? rawMsg.delivery.mids.filter((m): m is string => typeof m === "string")
            : [];
          if (mids.length > 0) {
            await prisma.automationExecution
              .updateMany({
                where: {
                  metaPrivateReplyId: { in: mids },
                  dmDeliveredAt: null,
                },
                data: { dmDeliveredAt: new Date() },
              })
              .catch(() => {});
          }
          ignored++;
          continue;
        }

        if (isRecord(rawMsg.read)) {
          const reader = isRecord(rawMsg.sender) && isNonEmptyString(rawMsg.sender.id) ? rawMsg.sender.id : null;
          if (reader) {
            await prisma.automationExecution
              .updateMany({
                where: {
                  automation: { instagramAccountId: instagramAccount.id },
                  commenterIgsid: reader,
                  dmSentAt: { not: null },
                  dmReadAt: null,
                },
                data: { dmReadAt: new Date() },
              })
              .catch(() => {});
          }
          ignored++;
          continue;
        }

        const sender = isRecord(rawMsg.sender) ? rawMsg.sender : null;
        const senderId =
          sender && isNonEmptyString(sender.id) ? sender.id : null;
        if (!senderId || senderId === entryInstagramUserId) {
          ignored++;
          continue;
        }

        let payloadString: string | null = null;
        let inboundText: string | null = null;

        if (msgObj) {
          if (isNonEmptyString(msgObj.text)) {
            inboundText = msgObj.text;
          }
          if (
            isRecord(msgObj.quick_reply) &&
            isNonEmptyString(msgObj.quick_reply.payload)
          ) {
            payloadString = msgObj.quick_reply.payload;
          }
        } else if (
          isRecord(rawMsg.postback) &&
          isNonEmptyString(rawMsg.postback.payload)
        ) {
          payloadString = rawMsg.postback.payload;
        }

        let providerEventId: string;
        if (msgObj && isNonEmptyString(msgObj.mid)) {
          providerEventId = msgObj.mid;
        } else if (
          isRecord(rawMsg.postback) &&
          isNonEmptyString(rawMsg.postback.mid)
        ) {
          providerEventId = rawMsg.postback.mid;
        } else {
          providerEventId = createHash("sha256")
            .update(JSON.stringify(rawMsg))
            .digest("hex");
        }

        // Fast-path Redis dedupe (authoritative check remains in PostgreSQL)
        const isFreshMsg = await tryFastPathDedupe(
          `ig:dedupe:msg:${entryInstagramUserId}:${providerEventId}`
        );
        if (!isFreshMsg) {
          duplicates++;
          continue;
        }

        let executionId: string | null = null;
        let validExecution = false;
        let selectedProductIndex: number | undefined = undefined;

        if (payloadString && payloadString.startsWith("WATCH_PRODUCT:")) {
          const parts = payloadString.slice("WATCH_PRODUCT:".length).split(":");
          const productId = parts[0];
          const watchTypeRaw = parts[1];
          const watchType =
            watchTypeRaw === "PRICE_DROP"
              ? "PRICE_DROP"
              : watchTypeRaw === "BOTH"
                ? "BOTH"
                : "RESTOCK";

          if (productId && isValidUuid(productId)) {
            const product = await prisma.affiliateProduct.findFirst({
              where: { id: productId, userId: instagramAccount.userId },
              select: { id: true, price: true },
            });
            if (product) {
              const numericPrice = product.price
                ? Number.parseFloat(product.price.replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0] ?? "")
                : Number.NaN;
              await prisma.productWatchSubscription.upsert({
                where: {
                  productId_recipientIgId_watchType: {
                    productId: product.id,
                    recipientIgId: senderId,
                    watchType,
                  },
                },
                create: {
                  productId: product.id,
                  instagramAccountId: instagramAccount.id,
                  recipientIgId: senderId,
                  watchType,
                  subscribedPrice: Number.isFinite(numericPrice) ? numericPrice : null,
                  status: "ACTIVE",
                },
                update: {
                  status: "ACTIVE",
                  notifiedAt: null,
                  subscribedPrice: Number.isFinite(numericPrice) ? numericPrice : null,
                },
              });

              try {
                const token = decryptToken(instagramAccount.encryptedAccessToken);
                await metaGraphService.sendDirectMessage(
                  entryInstagramUserId,
                  senderId,
                  "You're on the list! We'll DM you as soon as this restocks or drops in price.",
                  token
                );
              } catch {
                // Best-effort confirmation
              }
              saved++;
              continue;
            }
          }
        } else if (payloadString && payloadString.startsWith("SELECT_PRODUCT:")) {
          const parts = payloadString.slice("SELECT_PRODUCT:".length).split(":");
          const targetAutomationId = parts[0];
          const targetProductId = parts[1];
          if (targetAutomationId && isValidUuid(targetAutomationId) && targetProductId) {
            const automationProducts = await prisma.automationProduct.findMany({
              where: {
                automationId: targetAutomationId,
                automation: { instagramAccountId: instagramAccount.id },
              },
              orderBy: { sortOrder: "asc" },
              select: { id: true, affiliateProductId: true },
            });
            const matchedIdx = automationProducts.findIndex(
              (p) => p.id === targetProductId || p.affiliateProductId === targetProductId
            );
            if (matchedIdx >= 0) {
              const execution = await prisma.automationExecution.findFirst({
                where: {
                  automationId: targetAutomationId,
                  commenterIgsid: senderId,
                },
                orderBy: { createdAt: "desc" },
                select: { id: true },
              });
              if (execution) {
                executionId = execution.id;
                validExecution = true;
                selectedProductIndex = matchedIdx;
              }
            }
          }
        } else if (payloadString && payloadString.startsWith("PRODUCT_SELECT:")) {
          const parts = payloadString.slice("PRODUCT_SELECT:".length).split(":");
          const candidateId = parts[0];
          const idx = Number.parseInt(parts[1] ?? "", 10);
          if (candidateId && isValidUuid(candidateId) && Number.isInteger(idx) && idx >= 0) {
            const execution = await prisma.automationExecution.findFirst({
              where: {
                id: candidateId,
                automation: { instagramAccountId: instagramAccount.id },
              },
              select: { id: true },
            });
            if (execution) {
              executionId = execution.id;
              validExecution = true;
              selectedProductIndex = idx;
            }
          }
        } else if (senderId && payloadString && payloadString.startsWith("FOLLOW_CHECK:")) {
          let candidateExecutionId: string | null = null;

          if (features.FOLLOW_CHECK_SIGNED_TOKENS) {
            candidateExecutionId = verifyFollowCheckPayload(
              payloadString,
              env.SESSION_SECRET
            );
            if (!candidateExecutionId) {
              logger.warn(
                { accountId: instagramAccount.id, sender: maskIgsid(senderId), mid: providerEventId },
                "Rejected unsigned or tampered FOLLOW_CHECK payload"
              );
              ignored++;
              continue;
            }
          } else {
            // Even when signed tokens are disabled, strip optional .<hmac> suffix and validate UUID
            const rawToken = payloadString.slice("FOLLOW_CHECK:".length);
            const dotIdx = rawToken.indexOf(".");
            const maybeId = dotIdx > 0 ? rawToken.slice(0, dotIdx) : rawToken;
            if (isValidUuid(maybeId)) {
              candidateExecutionId = maybeId;
            }
          }

          if (candidateExecutionId && isValidUuid(candidateExecutionId)) {
            const execution = await prisma.automationExecution.findFirst({
              where: {
                id: candidateExecutionId,
                automation: {
                  instagramAccountId: instagramAccount.id,
                },
              },
              select: { id: true },
            });

            if (execution) {
              executionId = execution.id;
              validExecution = true;
              logger.info(
                { executionId, sender: maskIgsid(senderId), mid: providerEventId, trigger: "quick_reply" },
                "Resolved execution from FOLLOW_CHECK payload"
              );
            } else {
              logger.warn(
                { candidateExecutionId, accountId: instagramAccount.id, mid: providerEventId },
                "Follow check execution does not belong to this Instagram account or does not exist"
              );
            }
          }
        } else if (inboundText) {
          // Typed consent fallback (desktop & mobile): any text from a user with a pending
          // unexpired (<24h) follow/button execution triggers verification.
          const windowCutoff = new Date(Date.now() - MESSAGING_WINDOW_MS);
          const openExecution = await prisma.automationExecution.findFirst({
            where: {
              automation: { instagramAccountId: instagramAccount.id },
              OR: [
                { commenterIgsid: senderId },
                { webhookEvent: { commenterInstagramId: senderId } },
              ],
              createdAt: { gte: windowCutoff },
              status: { notIn: ["COMPLETED", "CANCELLED"] },
              conversationState: {
                notIn: ["COMPLETED", "EXPIRED_WINDOW", "FAILED", "NEEDS_RECONNECT"],
              },
              followCheckStatus: {
                in: ["PENDING", "FAILED", "RETRY_PENDING", "UNKNOWN"],
              },
            },
            orderBy: { createdAt: "desc" },
            select: { id: true, followCheckSentAt: true },
          });

          if (openExecution) {
            if (openExecution.followCheckSentAt && openExecution.followCheckSentAt < windowCutoff) {
              logger.info(
                { executionId: openExecution.id, sender: maskIgsid(senderId), mid: providerEventId },
                "Open execution 24h messaging window expired; ignoring typed consent"
              );
            } else {
              executionId = openExecution.id;
              validExecution = true;
              logger.info(
                { executionId, sender: maskIgsid(senderId), mid: providerEventId, trigger: "text_consent" },
                "Resolved open execution from typed DM consent"
              );
            }
          } else if (features.DM_ME_FALLBACK) {
            // Opt-in DM-me fallback: match inbound DM text against active dmMeFallbackEnabled automations
            const dmFallbacks = await prisma.automation.findMany({
              where: {
                instagramAccountId: instagramAccount.id,
                status: "ACTIVE",
                dmMeFallbackEnabled: true,
              },
              orderBy: { createdAt: "asc" },
            });

            for (const auto of dmFallbacks) {
              const mode =
                auto.triggerType === "ANY_COMMENT"
                  ? "ANY"
                  : auto.keywordMatchMode;
              const match = matchCommentKeywords(
                inboundText,
                mode,
                auto.keywords
              );
              if (match.matched) {
                // Create synthetic WebhookEvent + Execution for DM-me fallback (deduped by providerEventId)
                const synthetic = await prisma.$transaction(async (tx) => {
                  const we = await tx.webhookEvent.upsert({
                    where: {
                      instagramAccountId_commentId: {
                        instagramAccountId: instagramAccount.id,
                        commentId: `dm:${providerEventId}`,
                      },
                    },
                    create: {
                      instagramAccountId: instagramAccount.id,
                      commentId: `dm:${providerEventId}`,
                      mediaId: auto.mediaId ?? "dm_fallback",
                      commenterInstagramId: senderId,
                      commentText: inboundText!,
                      eventPayload: JSON.parse(JSON.stringify(rawMsg)),
                      status: "PROCESSED",
                    },
                    update: {},
                    select: { id: true },
                  });

                  const exec = await tx.automationExecution.upsert({
                    where: { webhookEventId: we.id },
                    create: {
                      automationId: auto.id,
                      webhookEventId: we.id,
                      commenterIgsid: senderId,
                      status: "PROCESSING",
                      publicReplyStatus: "SKIPPED",
                      privateReplyStatus: "SUCCESS",
                      conversationState: "TAPPED",
                    },
                    update: {},
                    select: { id: true },
                  });
                  return exec.id;
                });

                executionId = synthetic;
                validExecution = true;
                break;
              }
            }
          }

          // Feature 10: FAQ Auto-Reply & Human Handoff for incoming DM questions
          if (!validExecution && inboundText) {
            const recentExec = await prisma.automationExecution.findFirst({
              where: {
                commenterIgsid: senderId,
                automation: {
                  instagramAccountId: instagramAccount.id,
                  faqAutoReplyEnabled: true,
                },
              },
              orderBy: { createdAt: "desc" },
              include: {
                webhookEvent: { select: { commenterUsername: true } },
                automation: {
                  include: {
                    instagramAccount: {
                      select: {
                        instagramUserId: true,
                        encryptedAccessToken: true,
                      },
                    },
                    products: {
                      orderBy: { sortOrder: "asc" },
                      take: 1,
                      include: {
                        affiliateProduct: {
                          select: { id: true, price: true, faqData: true },
                        },
                      },
                    },
                  },
                },
              },
            });

            if (recentExec) {
              const firstProd = recentExec.automation.products[0];
              const faqResult = matchProductFaq(
                inboundText,
                (firstProd?.affiliateProduct?.faqData as ProductFaqData | null) ?? null,
                firstProd?.affiliateProduct?.price ?? firstProd?.price ?? null
              );

              if (faqResult.type === "ANSWERED" || faqResult.type === "HANDOFF") {
                const replyText =
                  faqResult.type === "ANSWERED"
                    ? faqResult.answer
                    : recentExec.automation.faqHoldingReply;

                if (faqResult.type === "HANDOFF") {
                  await prisma.faqHandoff
                    .create({
                      data: {
                        automationId: recentExec.automationId,
                        productId: firstProd?.affiliateProduct?.id ?? null,
                        instagramAccountId: instagramAccount.id,
                        senderIgId: senderId,
                        senderHandle: recentExec.webhookEvent.commenterUsername ?? null,
                        channel: "DM",
                        questionText: inboundText.slice(0, 1000),
                        status: "OPEN",
                      },
                    })
                    .catch(() => {});
                }

                if (recentExec.automation.instagramAccount) {
                  try {
                    const token = decryptToken(
                      recentExec.automation.instagramAccount.encryptedAccessToken
                    );
                    await metaGraphService.sendDirectMessage(
                      recentExec.automation.instagramAccount.instagramUserId,
                      senderId,
                      replyText,
                      token
                    );
                  } catch {
                    // Best-effort DM reply
                  }
                }

                continue;
              }
            }

            // Feature 13: Route Story Replies & Direct DMs through the automation matcher
            const msgSurface = detectMessagingSurface(rawMsg);
            const surfaceCandidates = await prisma.automation.count({
              where: {
                instagramAccountId: instagramAccount.id,
                status: "ACTIVE",
                triggerSurfaces: { has: msgSurface },
              },
            });
            if (surfaceCandidates > 0) {
              const we = await prisma.webhookEvent.upsert({
                where: {
                  instagramAccountId_commentId: {
                    instagramAccountId: instagramAccount.id,
                    commentId: `${msgSurface.toLowerCase()}:${providerEventId}`,
                  },
                },
                create: {
                  instagramAccountId: instagramAccount.id,
                  commentId: `${msgSurface.toLowerCase()}:${providerEventId}`,
                  mediaId: msgSurface,
                  commenterInstagramId: senderId,
                  commentText: inboundText,
                  eventPayload: JSON.parse(JSON.stringify(rawMsg)),
                  status: "RECEIVED",
                },
                update: {},
                select: {
                  id: true,
                  instagramAccountId: true,
                  mediaId: true,
                  commenterInstagramId: true,
                  commentText: true,
                },
              });
              await matchAndQueueAutomation(we.id, {
                ...we,
                triggerSurface: msgSurface,
              });
              saved++;
              continue;
            }
          }
        }

        // Persist messaging webhook event and outbox record atomically
        let messagingEventId: string | null = null;
        let outboxId: string | null = null;
        let outboxPending = false;

        try {
          const created = await prisma.$transaction(async (tx) => {
            const msgEvent = await tx.messagingWebhookEvent.create({
              data: {
                instagramAccountId: instagramAccount.id,
                providerEventId,
                senderId,
                recipientId: entryInstagramUserId,
                payload: payloadString ?? inboundText,
                executionId,
                rawPayload: JSON.parse(JSON.stringify(rawMsg)),
                status: "RECEIVED",
              },
              select: { id: true },
            });

            let obId: string | null = null;
            if (validExecution && executionId) {
              const ob = await tx.outboxEvent.upsert({
                where: {
                  eventType_aggregateId: {
                    eventType: "FOLLOW_CHECK",
                    aggregateId: msgEvent.id,
                  },
                },
                create: {
                  eventType: "FOLLOW_CHECK",
                  aggregateId: msgEvent.id,
                  payload: {
                    executionId,
                    igsid: senderId,
                    instagramUserId: entryInstagramUserId,
                    providerEventId,
                    messagingEventId: msgEvent.id,
                    ...(selectedProductIndex !== undefined ? { selectedProductIndex } : {}),
                  },
                  status: "PENDING",
                },
                update: {},
                select: { id: true },
              });
              obId = ob.id;
            }

            return { msgEventId: msgEvent.id, obId };
          });

          messagingEventId = created.msgEventId;
          outboxId = created.obId;
          outboxPending = Boolean(outboxId);
          saved++;
        } catch (error) {
          if (isDuplicateError(error)) {
            logger.info(
              { providerEventId, accountId: instagramAccount.id },
              "Duplicate messaging webhook event received"
            );
            duplicates++;

            const existingMsg = await prisma.messagingWebhookEvent.findUnique({
              where: {
                instagramAccountId_providerEventId: {
                  instagramAccountId: instagramAccount.id,
                  providerEventId,
                },
              },
              select: { id: true, executionId: true },
            });

            if (existingMsg && existingMsg.executionId) {
              const pendingOutbox = await prisma.outboxEvent.findUnique({
                where: {
                  eventType_aggregateId: {
                    eventType: "FOLLOW_CHECK",
                    aggregateId: existingMsg.id,
                  },
                },
                select: { id: true, status: true },
              });

              if (pendingOutbox && pendingOutbox.status === "PENDING") {
                messagingEventId = existingMsg.id;
                outboxId = pendingOutbox.id;
                outboxPending = true;
                executionId = existingMsg.executionId;
              }
            }

            if (!outboxPending) {
              continue;
            }
          } else {
            throw error;
          }
        }

        if (outboxPending && outboxId && executionId) {
          try {
            await enqueueFollowCheck({
              executionId,
              igsid: senderId,
              instagramUserId: entryInstagramUserId,
              providerEventId,
              ...(selectedProductIndex !== undefined ? { selectedProductIndex } : {}),
            });

            await Promise.all([
              prisma.outboxEvent.updateMany({
                where: { id: outboxId, status: "PENDING" },
                data: {
                  status: "DISPATCHED",
                  dispatchedAt: new Date(),
                  lastError: null,
                },
              }),
              messagingEventId
                ? prisma.messagingWebhookEvent.updateMany({
                    where: { id: messagingEventId, status: "RECEIVED" },
                    data: { status: "PROCESSING" },
                  })
                : Promise.resolve(),
            ]);
          } catch (err) {
            const errMsg =
              err instanceof Error ? err.message : "Redis enqueue failed";
            logger.warn(
              { executionId, outboxId, err: errMsg },
              "Immediate follow-check BullMQ dispatch failed; OutboxEvent preserved for recovery"
            );
            await prisma.outboxEvent
              .updateMany({
                where: { id: outboxId, status: "PENDING" },
                data: {
                  attempts: { increment: 1 },
                  lastError: errMsg,
                  nextAttemptAt: new Date(Date.now() + 5_000),
                },
              })
              .catch(() => {});
          }
        }
      }
    }

    // 2. Process changes events (comments)
    if (!Array.isArray(rawEntry.changes)) {
      if (!Array.isArray(rawEntry.messaging)) {
        ignored++;
      }
      continue;
    }

    for (const rawChange of rawEntry.changes) {
      if (
        !isRecord(rawChange) ||
        (rawChange.field !== "comments" && rawChange.field !== "live_comments") ||
        !isRecord(rawChange.value)
      ) {
        ignored++;
        continue;
      }

      const comment = rawChange.value;
      const changeSurface = detectCommentChangeSurface(rawChange.field, comment);
      const media = comment.media;
      const commenter = comment.from;

      if (
        !isNonEmptyString(comment.id) ||
        !isRecord(media) ||
        !isNonEmptyString(media.id) ||
        !isRecord(commenter) ||
        !isNonEmptyString(commenter.id) ||
        typeof comment.text !== "string"
      ) {
        ignored++;
        continue;
      }

      // D1: Ignore comments authored by our own connected Instagram account to prevent reply loops
      if (commenter.id === entryInstagramUserId) {
        logger.debug(
          { commentId: comment.id, accountId: instagramAccount.id },
          "Ignoring own-account comment to prevent reply loop"
        );
        ignored++;
        continue;
      }

      // D11: Redis fast-path dedupe (authoritative check remains PostgreSQL unique constraint)
      const isFreshComment = await tryFastPathDedupe(
        `ig:dedupe:comment:${entryInstagramUserId}:${comment.id}`
      );
      if (!isFreshComment) {
        duplicates++;
        continue;
      }

      let webhookEventId: string;
      let prefetchedEvent: {
        id: string;
        instagramAccountId: string | null;
        mediaId: string;
        commenterInstagramId: string;
        commentText: string;
      };

      try {
        const event = await prisma.webhookEvent.create({
          data: {
            instagramAccountId: instagramAccount.id,
            commentId: comment.id,
            mediaId: media.id,
            commenterInstagramId: commenter.id,
            commenterUsername: isNonEmptyString(commenter.username)
              ? commenter.username
              : null,
            commentText: comment.text,
            eventPayload: JSON.parse(JSON.stringify(comment)),
          },
          select: {
            id: true,
            instagramAccountId: true,
            mediaId: true,
            commenterInstagramId: true,
            commentText: true,
          },
        });

        webhookEventId = event.id;
        prefetchedEvent = event;
        saved++;
      } catch (error) {
        if (!isDuplicateError(error)) {
          throw error;
        }

        duplicates++;

        const existingEvent = await prisma.webhookEvent.findUnique({
          where: {
            instagramAccountId_commentId: {
              instagramAccountId: instagramAccount.id,
              commentId: comment.id,
            },
          },
          select: {
            id: true,
            instagramAccountId: true,
            mediaId: true,
            commenterInstagramId: true,
            commentText: true,
          },
        });

        if (!existingEvent) {
          throw new Error(
            `Duplicate webhook event could not be retrieved: ${comment.id}`
          );
        }

        webhookEventId = existingEvent.id;
        prefetchedEvent = existingEvent;
      }

      await matchAndQueueAutomation(webhookEventId, {
        ...prefetchedEvent,
        triggerSurface: changeSurface,
      });
    }
  }

  return { saved, duplicates, ignored };
}
