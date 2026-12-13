
import { prisma } from "@replyza/database";
import { decryptToken } from "@replyza/shared";
import { env } from "../config/env";
import { features } from "../config/features";
import { enqueueAutomationExecution } from "../queues/automation.queue";
import {
  scheduleBindingPollJob,
  cancelBindingPollJob,
} from "../queues/schedule-binding.queue";
import type {
  AutomationProductInput,
  CreateAutomationInput,
  PreflightDraftInput,
  UpdateAutomationInput
} from "../validators/automation.validator";
import { verifyProductLink } from "./link-health.service";
import { metaGraphService } from "./meta-graph.service";

async function validateProductOwnership(
  userId: string,
  products: AutomationProductInput[]
) {
  const ids = products
    .map((p) => p.affiliateProductId)
    .filter((id): id is string => Boolean(id));
  if (ids.length === 0) return;

  const uniqueIds = Array.from(new Set(ids));
  const owned = await prisma.affiliateProduct.findMany({
    where: { id: { in: uniqueIds }, userId },
    select: { id: true },
  });

  if (owned.length !== uniqueIds.length) {
    throw new AutomationError(
      "One or more selected affiliate products were not found",
      404
    );
  }
}

function mapProductCreateData(products: AutomationProductInput[]) {
  return products.map((p, index) => ({
    affiliateProductId: p.affiliateProductId ?? null,
    name: p.name,
    imageUrl: p.imageUrl ?? null,
    description: p.description ?? null,
    productUrl: p.productUrl ?? null,
    affiliateUrl: p.affiliateUrl,
    originalUrl: p.originalUrl ?? null,
    price: p.price ?? null,
    discountPrice: p.discountPrice ?? null,
    category: p.category ?? null,
    ctaLabel: p.ctaLabel || "Shop Now",
    customMessage: p.customMessage ?? null,
    couponCode: p.couponCode ?? null,
    brand: p.brand ?? null,
    sortOrder: p.sortOrder ?? index,
  }));
}

export class AutomationError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
    this.name = "AutomationError";
  }
}

// Create an automation.
export async function createAutomation(
  userId: string,
  input: CreateAutomationInput
) {
  const platform = input.platform ?? "INSTAGRAM";

  if (platform === "FACEBOOK") {
    const page = input.facebookPageId
      ? await prisma.facebookPage.findFirst({
          where: {
            id: input.facebookPageId,
            userId,
          },
          select: { id: true },
        })
      : null;

    if (!page) {
      throw new AutomationError("Facebook Page not found", 404);
    }
  } else {
    // Verify that the Instagram account belongs to this user.
    const account = input.instagramAccountId
      ? await prisma.instagramAccount.findFirst({
          where: {
            id: input.instagramAccountId,
            userId,
          },
          select: {
            id: true,
          },
        })
      : null;

    if (!account) {
      throw new AutomationError("Instagram account not found", 404);
    }
  }

  const resolvedTargetMode =
    input.targetMode ?? (input.mediaId ? "SPECIFIC_POST" : "ALL_POSTS");
  const normalizedMediaId =
    resolvedTargetMode === "SPECIFIC_POST" ? (input.mediaId ?? null) : null;

  const scheduledActivateAt =
    resolvedTargetMode === "SCHEDULED_TIME" && input.scheduledActivateAt
      ? new Date(input.scheduledActivateAt)
      : null;

  const bindingWindowEndAt =
    resolvedTargetMode === "SCHEDULED_TIME" && scheduledActivateAt
      ? input.bindingWindowEndAt
        ? new Date(input.bindingWindowEndAt)
        : new Date(
            scheduledActivateAt.getTime() +
              (input.bindingWindowMinutes ?? 30) * 60 * 1000
          )
      : null;

  // Drafts are allowed even when another automation exists on the same post;
  // duplicate active-post exclusivity is enforced on activation in updateAutomationStatus.

  const effectiveDeliveryMode = input.followRequired
    ? "BUTTON"
    : (input.deliveryMode ?? "DIRECT");

  let resolvedTemplateId: string | null = null;
  if (input.templateId) {
    try {
      const existingTemplate = await prisma.automationTemplate.findUnique({
        where: { id: input.templateId },
        select: { id: true },
      });
      resolvedTemplateId = existingTemplate ? existingTemplate.id : null;
    } catch {
      resolvedTemplateId = null;
    }
  }

  const products = input.products ?? [];
  await validateProductOwnership(userId, products);

  const effectiveDmLink = input.dmLink ?? products[0]?.affiliateUrl ?? null;

  try {
    return await prisma.automation.create({
      data: {
        platform,
        instagramAccountId: platform === "INSTAGRAM" ? (input.instagramAccountId ?? null) : null,
        facebookPageId: platform === "FACEBOOK" ? (input.facebookPageId ?? null) : null,
        facebookMediaType: platform === "FACEBOOK" ? (input.facebookMediaType ?? null) : null,
        name: input.name,
        targetMode: resolvedTargetMode,
        mediaId: normalizedMediaId,
        mediaPermalink: resolvedTargetMode === "SPECIFIC_POST" ? input.mediaPermalink : null,
        mediaType: resolvedTargetMode === "SPECIFIC_POST" ? input.mediaType : null,
        scheduledActivateAt,
        bindingWindowEndAt,
        mediaTypeFilter: input.mediaTypeFilter ?? "ANY",
        captionKeywordFilter: input.captionKeywordFilter ?? null,
        bindingStatus:
          resolvedTargetMode === "SCHEDULED_TIME" || resolvedTargetMode === "NEXT_POST"
            ? "PENDING"
            : null,
        bindingError: null,
        triggerType: input.triggerType,
        triggerSurfaces: input.triggerSurfaces ?? ["POST_REEL_COMMENT"],
        keywordMatchMode: input.keywordMatchMode ?? "CONTAINS",
        keywordMatchLogic: input.keywordMatchLogic ?? "ANY_KEYWORD",
        keywords: input.keywords,
        intentDetectionEnabled: input.intentDetectionEnabled ?? true,
        customIntentPhrases: input.customIntentPhrases ?? [],
        excludedPhrases: input.excludedPhrases ?? [],
        publicReplyEnabled: input.publicReplyEnabled ?? true,
        publicReplyText: input.publicReplyText,
        publicReplyVariations: input.publicReplyVariations ?? [],
        dmMessageText: input.dmMessageText,
        dmLink: effectiveDmLink,
        productDeliveryMode: input.productDeliveryMode ?? "SINGLE_MESSAGE",
        carouselChoiceMode: input.carouselChoiceMode ?? "SEND_ALL",
        productIntroText: input.productIntroText ?? null,
        productClosingText: input.productClosingText ?? null,
        deliveryMode: effectiveDeliveryMode,
        buttonLabel: input.buttonLabel ?? null,
        cooldownSeconds: input.cooldownSeconds ?? 0,
        dmMeFallbackEnabled: input.dmMeFallbackEnabled ?? false,
        followRequired: input.followRequired ?? false,
        followInstructionText: input.followInstructionText,
        followSuccessText: input.followSuccessText,
        followFallbackText: input.followFallbackText,
        followUpEnabled: input.followUpEnabled ?? false,
        followUpText: input.followUpText ?? null,
        faqAutoReplyEnabled: input.faqAutoReplyEnabled ?? false,
        faqHoldingReply:
          input.faqHoldingReply ??
          "Thanks for asking! Checking this for you and will reply shortly.",
        similarSuggestionsEnabled: input.similarSuggestionsEnabled ?? false,
        unclickedFollowupDelayMinutes:
          input.unclickedFollowupDelayMinutes ?? 120,
        spamFilterEnabled: input.spamFilterEnabled ?? true,
        hideSpamComments: input.hideSpamComments ?? false,
        abTestEnabled: input.abTestEnabled ?? false,
        variantBConfig: input.variantBConfig ?? undefined,
        multilingualEnabled: input.multilingualEnabled ?? false,
        localizedTemplates: input.localizedTemplates ?? undefined,
        templateId: resolvedTemplateId,
        status: "DRAFT",
        products: products.length > 0 ? { create: mapProductCreateData(products) } : undefined,
      },
      include: {
        products: { orderBy: { sortOrder: "asc" } },
      },
    });
  } catch (error) {
    // Handle a duplicate created by a concurrent request.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new AutomationError(
        "An automation already exists for this post",
        409
      );
    }

    throw error;
  }
}

// List all automations belonging to a user.
export async function getUserAutomations(userId: string) {
  return prisma.automation.findMany({
    where: {
      OR: [
        { instagramAccount: { userId } },
        { facebookPage: { userId } },
      ],
    },
    include: {
      instagramAccount: {
        select: {
          id: true,
          username: true,
          instagramUserId: true
        }
      },
      facebookPage: {
        select: {
          id: true,
          pageId: true,
          pageName: true
        }
      },
      products: {
        orderBy: { sortOrder: "asc" }
      },
      alerts: {
        where: { resolvedAt: null },
        orderBy: { createdAt: "desc" }
      }
    },
    orderBy: {
      createdAt: "desc"
    }
  });
}

// Get one automation.
export async function getAutomationById(
  userId: string,
  automationId: string
) {
  const automation = await prisma.automation.findFirst({
    where: {
      id: automationId,
      OR: [
        { instagramAccount: { userId } },
        { facebookPage: { userId } },
      ],
    },
    include: {
      instagramAccount: {
        select: {
          id: true,
          username: true,
          instagramUserId: true
        }
      },
      facebookPage: {
        select: {
          id: true,
          pageId: true,
          pageName: true
        }
      },
      products: {
        orderBy: { sortOrder: "asc" }
      },
      alerts: {
        where: { resolvedAt: null },
        orderBy: { createdAt: "desc" }
      }
    }
  });

  if (!automation) {
    throw new AutomationError(
      "Automation not found",
      404
    );
  }

  return automation;
}

export function resolveScheduleUpdateFields(
  existing: {
    status: string;
    targetMode: "SPECIFIC_POST" | "ALL_POSTS" | "NEXT_POST" | "SCHEDULED_TIME";
    scheduledActivateAt: Date | null;
    bindingWindowEndAt: Date | null;
    mediaTypeFilter: "ANY" | "REELS" | "FEED";
    captionKeywordFilter: string | null;
  },
  scalarInput: {
    targetMode?: "SPECIFIC_POST" | "ALL_POSTS" | "NEXT_POST" | "SCHEDULED_TIME";
    scheduledActivateAt?: string | null;
    bindingWindowEndAt?: string | null;
    mediaTypeFilter?: "ANY" | "REELS" | "FEED";
    captionKeywordFilter?: string | null;
  },
  bindingWindowMinutes?: number
) {
  const nextTargetMode = scalarInput.targetMode ?? existing.targetMode;
  const explicitlySwitchedAwayFromScheduled =
    existing.targetMode === "SCHEDULED_TIME" &&
    scalarInput.targetMode !== undefined &&
    scalarInput.targetMode !== "SCHEDULED_TIME";

  if (nextTargetMode === "SCHEDULED_TIME") {
    const nextScheduledAt = scalarInput.scheduledActivateAt
      ? new Date(scalarInput.scheduledActivateAt)
      : existing.scheduledActivateAt;

    const nextWindowEnd =
      scalarInput.bindingWindowEndAt !== undefined
        ? scalarInput.bindingWindowEndAt
          ? new Date(scalarInput.bindingWindowEndAt)
          : existing.bindingWindowEndAt
        : bindingWindowMinutes !== undefined && nextScheduledAt
          ? new Date(nextScheduledAt.getTime() + bindingWindowMinutes * 60 * 1000)
          : scalarInput.scheduledActivateAt && nextScheduledAt
            ? new Date(nextScheduledAt.getTime() + 30 * 60 * 1000)
            : existing.bindingWindowEndAt;

    return {
      targetMode: nextTargetMode,
      scheduledActivateAt: nextScheduledAt,
      bindingWindowEndAt: nextWindowEnd,
      mediaTypeFilter: scalarInput.mediaTypeFilter ?? existing.mediaTypeFilter,
      captionKeywordFilter:
        scalarInput.captionKeywordFilter !== undefined
          ? scalarInput.captionKeywordFilter
          : existing.captionKeywordFilter,
    };
  }

  if (explicitlySwitchedAwayFromScheduled) {
    return {
      targetMode: nextTargetMode,
      scheduledActivateAt: null,
      bindingWindowEndAt: null,
      mediaTypeFilter: scalarInput.mediaTypeFilter ?? existing.mediaTypeFilter,
      captionKeywordFilter:
        scalarInput.captionKeywordFilter !== undefined
          ? scalarInput.captionKeywordFilter
          : existing.captionKeywordFilter,
    };
  }

  return {
    targetMode: nextTargetMode,
    scheduledActivateAt: existing.scheduledActivateAt,
    bindingWindowEndAt: existing.bindingWindowEndAt,
    mediaTypeFilter: scalarInput.mediaTypeFilter ?? existing.mediaTypeFilter,
    captionKeywordFilter:
      scalarInput.captionKeywordFilter !== undefined
        ? scalarInput.captionKeywordFilter
        : existing.captionKeywordFilter,
  };
}

// Update automation settings.
export async function updateAutomation(
  userId: string,
  automationId: string,
  input: UpdateAutomationInput
) {
  const existing = await getAutomationById(
    userId,
    automationId
  );

  const nextTriggerType = input.triggerType ?? existing.triggerType;
  const nextKeywords = input.keywords ?? existing.keywords;

  if (nextTriggerType === "KEYWORD" && nextKeywords.length === 0) {
    throw new AutomationError(
      "At least one keyword is required",
      400
    );
  }

  if (nextTriggerType === "ANY_COMMENT" && nextKeywords.length > 0) {
    throw new AutomationError(
      "Keywords are not allowed for ANY_COMMENT automation",
      400
    );
  }

  const { products, bindingWindowMinutes, ...scalarInput } = input;

  if (products !== undefined) {
    await validateProductOwnership(userId, products);
  }

  const resolvedSchedule = resolveScheduleUpdateFields(
    existing,
    scalarInput,
    bindingWindowMinutes
  );

  const updated = await prisma.$transaction(async (tx) => {
    if (products !== undefined) {
      await tx.automationProduct.deleteMany({
        where: { automationId },
      });
      if (products.length > 0) {
        await tx.automationProduct.createMany({
          data: mapProductCreateData(products).map((p) => ({
            ...p,
            automationId,
          })),
        });
      }
    }

    const {
      variantBConfig,
      localizedTemplates,
      targetMode: _tm,
      scheduledActivateAt: _sa,
      bindingWindowEndAt: _bw,
      mediaTypeFilter: _mtf,
      captionKeywordFilter: _ckf,
      ...restScalar
    } = scalarInput;
    return tx.automation.update({
      where: {
        id: automationId
      },
      data: {
        ...restScalar,
        targetMode: resolvedSchedule.targetMode,
        scheduledActivateAt: resolvedSchedule.scheduledActivateAt,
        bindingWindowEndAt: resolvedSchedule.bindingWindowEndAt,
        mediaTypeFilter: resolvedSchedule.mediaTypeFilter,
        captionKeywordFilter: resolvedSchedule.captionKeywordFilter,
        ...(variantBConfig !== undefined && variantBConfig !== null ? { variantBConfig } : {}),
        ...(localizedTemplates !== undefined && localizedTemplates !== null ? { localizedTemplates } : {}),
        ...(resolvedSchedule.targetMode === "SCHEDULED_TIME" && existing.status === "EXPIRED" && resolvedSchedule.bindingWindowEndAt && resolvedSchedule.bindingWindowEndAt.getTime() > Date.now()
          ? { status: "SCHEDULED" }
          : {}),
        ...(products !== undefined && scalarInput.dmLink === undefined
          ? { dmLink: products[0]?.affiliateUrl ?? existing.dmLink }
          : {}),
      },
      include: {
        products: {
          orderBy: { sortOrder: "asc" }
        }
      }
    });
  });

  const bindingAccountId = updated.instagramAccountId ?? updated.facebookPageId;
  if (updated.status === "SCHEDULED" && updated.targetMode === "SCHEDULED_TIME" && updated.scheduledActivateAt && bindingAccountId) {
    await scheduleBindingPollJob(updated.id, bindingAccountId, updated.scheduledActivateAt).catch(() => {});
  } else {
    await cancelBindingPollJob(updated.id).catch(() => {});
  }

  return updated;
}

// Activate, schedule, or pause automation.
export async function updateAutomationStatus(
  userId: string,
  automationId: string,
  status: "ACTIVE" | "PAUSED" | "SCHEDULED"
) {
  const existing = await getAutomationById(userId, automationId);

  let targetStatus = status;

  if (
    (status === "ACTIVE" || status === "SCHEDULED") &&
    existing.targetMode === "SCHEDULED_TIME" &&
    existing.mediaId === null
  ) {
    if (!existing.scheduledActivateAt) {
      throw new AutomationError("Scheduled automation is missing scheduledActivateAt", 400);
    }
    const windowEnd =
      existing.bindingWindowEndAt ??
      new Date(existing.scheduledActivateAt.getTime() + 30 * 60 * 1000);
    if (windowEnd.getTime() <= Date.now()) {
      throw new AutomationError("Scheduled binding window has already expired", 400);
    }
    targetStatus = "SCHEDULED";
  }

  if (targetStatus === "ACTIVE" && existing.mediaId !== null) {
    const activeSameMedia = await prisma.automation.findFirst({
      where: {
        ...(existing.platform === "FACEBOOK"
          ? { facebookPageId: existing.facebookPageId }
          : { instagramAccountId: existing.instagramAccountId }),
        mediaId: existing.mediaId,
        status: "ACTIVE",
        id: { not: automationId },
      },
      select: { id: true },
    });

    if (activeSameMedia) {
      throw new AutomationError(
        "An active automation already exists for this post",
        409
      );
    }
  }

  if (targetStatus === "ACTIVE" && existing.targetMode === "ALL_POSTS" && existing.mediaId === null) {
    const activeAllMedia = await prisma.automation.findFirst({
      where: {
        ...(existing.platform === "FACEBOOK"
          ? { facebookPageId: existing.facebookPageId }
          : { instagramAccountId: existing.instagramAccountId }),
        targetMode: "ALL_POSTS",
        mediaId: null,
        status: "ACTIVE",
        id: { not: automationId },
      },
      select: { id: true },
    });

    if (activeAllMedia) {
      throw new AutomationError(
        `Only one active all-media automation is allowed per ${existing.platform === "FACEBOOK" ? "Facebook Page" : "Instagram account"}`,
        409
      );
    }
  }

  const updated = await prisma.automation.update({
    where: {
      id: automationId
    },
    data: {
      status: targetStatus
    }
  });

  const bindingAccountId = existing.instagramAccountId ?? existing.facebookPageId;
  if (targetStatus === "SCHEDULED" && existing.scheduledActivateAt && bindingAccountId) {
    await scheduleBindingPollJob(
      existing.id,
      bindingAccountId,
      existing.scheduledActivateAt
    ).catch(() => {});
  } else if (targetStatus === "PAUSED") {
    await cancelBindingPollJob(existing.id).catch(() => {});
  }

  return updated;
}

// Delete automation.
export async function deleteAutomation(
  userId: string,
  automationId: string
) {
  await getAutomationById(userId, automationId);

  await cancelBindingPollJob(automationId).catch(() => {});

  await prisma.automation.delete({
    where: {
      id: automationId
    }
  });

  return {
    id: automationId,
    deleted: true
  };
}

export interface ListExecutionsFilter {
  automationId?: string;
  instagramAccountId?: string;
  status?: string;
  page?: number;
  limit?: number;
}

const VALID_EXECUTION_STATUSES = new Set([
  "PENDING",
  "PROCESSING",
  "RETRY_PENDING",
  "COMPLETED",
  "PARTIAL",
  "FAILED",
  "CANCELLED",
]);

export async function listUserExecutions(
  userId: string,
  filter: ListExecutionsFilter = {}
) {
  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.min(100, Math.max(1, filter.limit ?? 25));
  const skip = (page - 1) * limit;

  const statusFilter =
    filter.status && VALID_EXECUTION_STATUSES.has(filter.status)
      ? (filter.status as
          | "PENDING"
          | "PROCESSING"
          | "RETRY_PENDING"
          | "COMPLETED"
          | "PARTIAL"
          | "FAILED"
          | "CANCELLED")
      : undefined;

  const where = {
    automation: {
      ...(filter.automationId ? { id: filter.automationId } : {}),
      OR: [
        { instagramAccount: { userId } },
        { facebookPage: { userId } },
      ],
      ...(filter.instagramAccountId ? { instagramAccountId: filter.instagramAccountId } : {}),
    },
    ...(statusFilter ? { status: statusFilter } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.automationExecution.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        automationId: true,
        status: true,
        publicReplyStatus: true,
        privateReplyStatus: true,
        metaReplyId: true,
        metaPrivateReplyId: true,
        errorMessage: true,
        retryCount: true,
        lastAttemptAt: true,
        startedAt: true,
        completedAt: true,
        createdAt: true,
        followCheckStatus: true,
        followCheckSentAt: true,
        followCheckVerifiedAt: true,
        followCheckRetryCount: true,
        metaFollowCheckReplyId: true,
        followVerificationOutcome: true,
        followCheckError: true,
        conversationState: true,
        deliveryActions: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            actionType: true,
            status: true,
            attempts: true,
            metaId: true,
            lastErrorCode: true,
            lastErrorMessage: true,
            sentAt: true,
          },
        },
        automation: {
          select: {
            id: true,
            name: true,
            platform: true,
            mediaId: true,
            triggerType: true,
            followRequired: true,
            instagramAccount: {
              select: {
                id: true,
                username: true,
                instagramUserId: true,
              },
            },
            facebookPage: {
              select: {
                id: true,
                pageId: true,
                pageName: true,
              },
            },
          },
        },
        webhookEvent: {
          select: {
            id: true,
            commentId: true,
            mediaId: true,
            commenterUsername: true,
            commentText: true,
            status: true,
            receivedAt: true,
            processedAt: true,
          },
        },
        messagingEvents: {
          orderBy: { receivedAt: "desc" },
          take: 5,
          select: {
            id: true,
            providerEventId: true,
            status: true,
            receivedAt: true,
            processedAt: true,
          },
        },
        pendingFollowUnlock: {
          select: {
            id: true,
            status: true,
            unlockedAt: true,
            expiresAt: true,
          },
        },
      },
    }),
    prisma.automationExecution.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getUserExecutionById(
  userId: string,
  executionId: string
) {
  const execution = await prisma.automationExecution.findFirst({
    where: {
      id: executionId,
      automation: {
        instagramAccount: {
          userId,
        },
      },
    },
    select: {
      id: true,
      automationId: true,
      status: true,
      publicReplyStatus: true,
      privateReplyStatus: true,
      metaReplyId: true,
      metaPrivateReplyId: true,
      errorMessage: true,
      retryCount: true,
      lastAttemptAt: true,
      startedAt: true,
      completedAt: true,
      createdAt: true,
      followCheckStatus: true,
      followCheckSentAt: true,
      followCheckVerifiedAt: true,
      followCheckRetryCount: true,
      metaFollowCheckReplyId: true,
      followVerificationOutcome: true,
      followCheckError: true,
      conversationState: true,
      deliveryActions: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          actionType: true,
          status: true,
          attempts: true,
          metaId: true,
          lastErrorCode: true,
          lastErrorMessage: true,
          sentAt: true,
        },
      },
      automation: {
        select: {
          id: true,
          name: true,
          mediaId: true,
          triggerType: true,
          followRequired: true,
          instagramAccount: {
            select: {
              id: true,
              username: true,
              instagramUserId: true,
            },
          },
        },
      },
      webhookEvent: {
        select: {
          id: true,
          commentId: true,
          mediaId: true,
          commenterUsername: true,
          commentText: true,
          status: true,
          receivedAt: true,
          processedAt: true,
        },
      },
      messagingEvents: {
        orderBy: { receivedAt: "desc" },
        select: {
          id: true,
          providerEventId: true,
          status: true,
          receivedAt: true,
          processedAt: true,
        },
      },
    },
  });

  if (!execution) {
    throw new AutomationError("Execution not found", 404);
  }

  return execution;
}

export async function rebindScheduledAutomation(
  userId: string,
  automationId: string,
  bindingWindowMinutes = 30
) {
  const existing = await getAutomationById(userId, automationId);

  if (existing.targetMode !== "SCHEDULED_TIME" && existing.targetMode !== "NEXT_POST") {
    throw new AutomationError(
      "Only scheduled or next-post automations can be rebound",
      400
    );
  }

  if (existing.mediaId) {
    throw new AutomationError("Automation is already bound to a post", 400);
  }

  const now = new Date();
  const nextWindowEnd = new Date(now.getTime() + bindingWindowMinutes * 60 * 1000);
  const nextActivateAt =
    existing.targetMode === "SCHEDULED_TIME"
      ? existing.scheduledActivateAt && existing.scheduledActivateAt.getTime() > now.getTime()
        ? existing.scheduledActivateAt
        : now
      : null;

  const nextStatus = existing.targetMode === "SCHEDULED_TIME" ? "SCHEDULED" : "ACTIVE";

  const updated = await prisma.$transaction(async (tx) => {
    await tx.ownerAlert.updateMany({
      where: {
        automationId,
        type: "BINDING_FAILED",
        resolvedAt: null,
      },
      data: {
        resolvedAt: now,
        isRead: true,
      },
    });

    return tx.automation.update({
      where: { id: automationId },
      data: {
        status: nextStatus,
        bindingStatus: "PENDING",
        bindingError: null,
        scheduledActivateAt: nextActivateAt,
        bindingWindowEndAt:
          existing.targetMode === "SCHEDULED_TIME" ? nextWindowEnd : null,
      },
      include: {
        products: { orderBy: { sortOrder: "asc" } },
        alerts: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" } },
      },
    });
  });

  const updatedBindingAccountId = updated.instagramAccountId ?? updated.facebookPageId;
  if (updated.status === "SCHEDULED" && updated.scheduledActivateAt && updatedBindingAccountId) {
    await scheduleBindingPollJob(
      updated.id,
      updatedBindingAccountId,
      updated.scheduledActivateAt
    ).catch(() => {});
  }

  return updated;
}

export interface PreflightCheckItem {
  key: string;
  label: string;
  status: "pass" | "warn" | "fail";
  message: string;
}

export interface PreflightResult {
  ok: boolean;
  errors: PreflightCheckItem[];
  warnings: PreflightCheckItem[];
  checks: PreflightCheckItem[];
}

export async function runAutomationPreflight(
  userId: string,
  input: PreflightDraftInput
): Promise<PreflightResult> {
  const checks: PreflightCheckItem[] = [];

  let platform: "INSTAGRAM" | "FACEBOOK" = input.platform ?? "INSTAGRAM";
  let instagramAccountId = input.instagramAccountId ?? null;
  let facebookPageId = input.facebookPageId ?? null;
  let targetMode = input.targetMode ?? "SPECIFIC_POST";
  let mediaId = input.mediaId ?? null;
  let triggerType = input.triggerType ?? "KEYWORD";
  let cooldownSeconds = input.cooldownSeconds ?? 0;
  let followRequired = input.followRequired ?? false;
  let dmLink = input.dmLink ?? null;
  let productDeliveryMode = input.productDeliveryMode ?? "SINGLE_MESSAGE";
  let products = input.products ?? [];

  if (input.automationId) {
    const existing = await getAutomationById(userId, input.automationId);
    platform = input.platform ?? existing.platform;
    instagramAccountId = instagramAccountId ?? existing.instagramAccountId;
    facebookPageId = facebookPageId ?? existing.facebookPageId;
    targetMode = input.targetMode ?? existing.targetMode;
    mediaId = input.mediaId !== undefined ? input.mediaId : existing.mediaId;
    triggerType = input.triggerType ?? existing.triggerType;
    cooldownSeconds = input.cooldownSeconds ?? existing.cooldownSeconds;
    followRequired = input.followRequired ?? existing.followRequired;
    dmLink = input.dmLink !== undefined ? input.dmLink : existing.dmLink;
    productDeliveryMode = input.productDeliveryMode ?? existing.productDeliveryMode;
    if (input.products === undefined) {
      products = existing.products.map((p) => ({
        affiliateProductId: p.affiliateProductId,
        name: p.name,
        imageUrl: p.imageUrl,
        affiliateUrl: p.affiliateUrl,
      }));
    }
  }

  // 1. Duplicate active automation check
  const hasChannelTarget =
    platform === "FACEBOOK" ? Boolean(facebookPageId) : Boolean(instagramAccountId);
  if (hasChannelTarget && (mediaId || targetMode === "ALL_POSTS")) {
    const duplicate = await prisma.automation.findFirst({
      where: {
        ...(platform === "FACEBOOK" ? { facebookPageId } : { instagramAccountId }),
        status: "ACTIVE",
        ...(input.automationId ? { id: { not: input.automationId } } : {}),
        ...(mediaId ? { mediaId } : { targetMode: "ALL_POSTS", mediaId: null }),
      },
      select: { id: true, name: true },
    });

    if (duplicate) {
      checks.push({
        key: "duplicate_media",
        label: "Duplicate automation check",
        status: "fail",
        message: `Active automation "${duplicate.name}" is already attached to this ${mediaId ? "post" : "account (All Posts)"}.`,
      });
    } else {
      checks.push({
        key: "duplicate_media",
        label: "Duplicate automation check",
        status: "pass",
        message: "No conflicting active automation found.",
      });
    }
  } else {
    checks.push({
      key: "duplicate_media",
      label: "Duplicate automation check",
      status: "pass",
      message: "Target post has no conflicting active automation.",
    });
  }

  // 2. Product image & link health check
  const catalogIds = products
    .map((p) => p.affiliateProductId)
    .filter((id): id is string => Boolean(id));

  const catalogProducts =
    catalogIds.length > 0
      ? await prisma.affiliateProduct.findMany({
          where: { id: { in: catalogIds }, userId },
          select: {
            id: true,
            name: true,
            imageUrl: true,
            affiliateUrl: true,
            linkStatus: true,
            lastCheckError: true,
          },
        })
      : [];

  const catalogMap = new Map(catalogProducts.map((p) => [p.id, p]));
  let linkFailed = false;
  let linkWarned = false;
  let imageWarned = false;

  for (const prod of products) {
    const catalog = prod.affiliateProductId ? catalogMap.get(prod.affiliateProductId) : undefined;
    const effectiveUrl = prod.affiliateUrl || catalog?.affiliateUrl;
    const effectiveImage = prod.imageUrl !== undefined ? prod.imageUrl : catalog?.imageUrl;
    const prodName = prod.name || catalog?.name || "Product";

    if (!effectiveImage && (productDeliveryMode === "GENERIC_CARDS" || products.length > 1)) {
      imageWarned = true;
      checks.push({
        key: `product_image_${prodName}`,
        label: `Product image (${prodName})`,
        status: "warn",
        message: `"${prodName}" has no image URL; Instagram cards look better with a product image.`,
      });
    }

    if (catalog) {
      if (catalog.linkStatus === "BROKEN" && catalog.lastCheckError?.includes("403")) {
        linkWarned = true;
        checks.push({
          key: `product_link_${catalog.id}`,
          label: `Link check (${prodName})`,
          status: "warn",
          message: `Site blocked automated check — HTTP 403 (${prodName}). Verify manually if needed.`,
        });
      } else if (catalog.linkStatus === "BROKEN") {
        linkFailed = true;
        checks.push({
          key: `product_link_${catalog.id}`,
          label: `Link health (${prodName})`,
          status: "fail",
          message: `"${prodName}" has a broken destination link${catalog.lastCheckError ? ` (${catalog.lastCheckError})` : ""}. Swap the link before launching.`,
        });
      } else if (catalog.linkStatus === "DIRECT_NO_COMMISSION") {
        linkWarned = true;
        checks.push({
          key: `product_link_${catalog.id}`,
          label: `Affiliate monetization (${prodName})`,
          status: "warn",
          message:
            catalog.lastCheckError?.includes("403")
              ? `Site blocked automated check — HTTP 403 (${prodName}); no affiliate tag detected.`
              : `"${prodName}" points to a direct marketplace URL (no affiliate commission detected).`,
        });
      }
    } else if (effectiveUrl) {
      const check = await verifyProductLink(effectiveUrl);
      if (check.httpStatus === 403) {
        linkWarned = true;
        checks.push({
          key: `product_link_${prodName}`,
          label: `Link check (${prodName})`,
          status: "warn",
          message: `Site blocked automated check — HTTP 403 (${prodName}).`,
        });
      } else if (check.linkStatus === "BROKEN") {
        linkFailed = true;
        checks.push({
          key: `product_link_${prodName}`,
          label: `Link health (${prodName})`,
          status: "fail",
          message: `"${prodName}" link failed verification (${check.lastCheckError ?? "unreachable"}).`,
        });
      } else if (check.linkStatus === "DIRECT_NO_COMMISSION") {
        linkWarned = true;
        checks.push({
          key: `product_link_${prodName}`,
          label: `Affiliate monetization (${prodName})`,
          status: "warn",
          message: `"${prodName}" uses a direct URL with no affiliate tag detected.`,
        });
      }
    }
  }

  if (!linkFailed && !linkWarned && !imageWarned) {
    if (dmLink && products.length === 0) {
      const linkCheck = await verifyProductLink(dmLink);
      if (linkCheck.httpStatus === 403) {
        checks.push({
          key: "product_links",
          label: "DM link health",
          status: "warn",
          message: "Site blocked automated check — HTTP 403. Verify destination manually if needed.",
        });
      } else if (linkCheck.linkStatus === "BROKEN") {
        checks.push({
          key: "product_links",
          label: "DM link health",
          status: "fail",
          message: `DM link failed verification (${linkCheck.lastCheckError ?? "unreachable"}).`,
        });
      } else if (linkCheck.linkStatus === "DIRECT_NO_COMMISSION") {
        checks.push({
          key: "product_links",
          label: "DM link health",
          status: "warn",
          message: "DM link is reachable, but no affiliate network/tag was detected.",
        });
      } else {
        checks.push({
          key: "product_links",
          label: "Product & link health",
          status: "pass",
          message: "DM link verified healthy.",
        });
      }
    } else {
      checks.push({
        key: "product_links",
        label: "Product & link health",
        status: "pass",
        message:
          products.length > 0
            ? `All ${products.length} attached product(s) passed image and link checks.`
            : "No broken product links detected.",
      });
    }
  }

  // 3. Channel OAuth & webhook subscription health check
  if (platform === "FACEBOOK") {
    if (facebookPageId) {
      const page = await prisma.facebookPage.findFirst({
        where: { id: facebookPageId, userId },
        select: {
          id: true,
          pageName: true,
          isActive: true,
          encryptedPageAccessToken: true,
          tokenExpiresAt: true,
          webhookSubscribed: true,
        },
      });

      if (!page || !page.isActive) {
        checks.push({
          key: "facebook_connection",
          label: "Facebook Page OAuth & webhooks",
          status: "fail",
          message: "Connected Facebook Page not found or inactive.",
        });
      } else {
        let tokenValid = true;
        try {
          decryptToken(page.encryptedPageAccessToken, env.META_TOKEN_ENCRYPTION_KEY);
        } catch {
          tokenValid = false;
        }

        if (!tokenValid || (page.tokenExpiresAt && page.tokenExpiresAt.getTime() <= Date.now())) {
          checks.push({
            key: "facebook_connection",
            label: "Facebook Page OAuth & webhooks",
            status: "fail",
            message: `Access token for "${page.pageName}" is expired or unreadable. Please reconnect Facebook Pages.`,
          });
        } else if (!page.webhookSubscribed) {
          checks.push({
            key: "facebook_connection",
            label: "Facebook Page OAuth & webhooks",
            status: "warn",
            message: `Webhook subscription is not active for "${page.pageName}".`,
          });
        } else {
          checks.push({
            key: "facebook_connection",
            label: "Facebook Page OAuth & webhooks",
            status: "pass",
            message: `Facebook Page "${page.pageName}" OAuth token and webhooks are active.`,
          });
        }
      }
    } else {
      checks.push({
        key: "facebook_connection",
        label: "Facebook Page OAuth & webhooks",
        status: "fail",
        message: "Select a Facebook Page to run preflight.",
      });
    }

    if (followRequired) {
      checks.push({
        key: "facebook_follow_gate",
        label: "Facebook follow-gate limitation",
        status: "warn",
        message:
          "Facebook Graph API does not support hard follower verification; Replyza will send a soft follow-page prompt instead.",
      });
    }
  } else if (instagramAccountId) {
    const account = await prisma.instagramAccount.findFirst({
      where: { id: instagramAccountId, userId },
      select: {
        id: true,
        username: true,
        status: true,
        encryptedAccessToken: true,
        tokenExpiresAt: true,
        webhookSubscribedAt: true,
        webhookSubscriptionError: true,
      },
    });

    if (!account) {
      checks.push({
        key: "instagram_connection",
        label: "Instagram OAuth & webhooks",
        status: "fail",
        message: "Connected Instagram account not found.",
      });
    } else if (account.status === "NEEDS_RECONNECT") {
      checks.push({
        key: "instagram_connection",
        label: "Instagram OAuth & webhooks",
        status: "fail",
        message: `@${account.username} needs reconnection in Settings before automations can send DMs.`,
      });
    } else {
      let tokenValid = true;
      try {
        decryptToken(account.encryptedAccessToken, env.META_TOKEN_ENCRYPTION_KEY);
      } catch {
        tokenValid = false;
      }

      if (!tokenValid || (account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now())) {
        checks.push({
          key: "instagram_connection",
          label: "Instagram OAuth & webhooks",
          status: "fail",
          message: `Access token for @${account.username} is expired or unreadable. Please reconnect Instagram.`,
        });
      } else if (account.webhookSubscriptionError || !account.webhookSubscribedAt) {
        checks.push({
          key: "instagram_connection",
          label: "Instagram OAuth & webhooks",
          status: "warn",
          message:
            account.webhookSubscriptionError ||
            `Webhook subscription timestamp missing for @${account.username}; verify webhook health in Settings.`,
        });
      } else {
        checks.push({
          key: "instagram_connection",
          label: "Instagram OAuth & webhooks",
          status: "pass",
          message: `@${account.username} OAuth token and webhook subscription are active.`,
        });
      }
    }
  } else {
    checks.push({
      key: "instagram_connection",
      label: "Instagram OAuth & webhooks",
      status: "fail",
      message: "Select an Instagram account to run preflight.",
    });
  }

  // 4. Rate-limit / cooldown risk check
  if (triggerType === "ANY_COMMENT" && cooldownSeconds < 10) {
    checks.push({
      key: "rate_limit_risk",
      label: "Rate-limit & spam safety",
      status: "warn",
      message:
        "ANY_COMMENT trigger with <10s cooldown may hit Instagram DM rate limits on viral posts.",
    });
  } else if (cooldownSeconds === 0) {
    checks.push({
      key: "rate_limit_risk",
      label: "Rate-limit & spam safety",
      status: "warn",
      message: "Cooldown is 0s; consider setting a 30–60s cooldown for repeat commenters.",
    });
  } else {
    checks.push({
      key: "rate_limit_risk",
      label: "Rate-limit & spam safety",
      status: "pass",
      message: `Cooldown of ${cooldownSeconds}s is configured to protect against duplicate bursts.`,
    });
  }

  const errors = checks.filter((c) => c.status === "fail");
  const warnings = checks.filter((c) => c.status === "warn");

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checks,
  };
}

export async function runAutomationPreflightById(
  userId: string,
  automationId: string
): Promise<PreflightResult> {
  return runAutomationPreflight(userId, { automationId });
}

export async function sendTestDm(
  userId: string,
  automationId: string,
  recipientIgId?: string
) {
  const automation = await prisma.automation.findFirst({
    where: {
      id: automationId,
      OR: [
        { instagramAccount: { userId } },
        { facebookPage: { userId } },
      ],
    },
    include: {
      instagramAccount: {
        select: {
          id: true,
          username: true,
          instagramUserId: true,
          status: true,
          encryptedAccessToken: true,
        },
      },
      facebookPage: {
        select: {
          id: true,
          pageId: true,
          pageName: true,
        },
      },
      products: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!automation) {
    throw new AutomationError("Automation not found", 404);
  }

  const productLines = automation.products.map(
    (p, idx) => `${idx + 1}. ${p.name}${p.price ? ` (${p.price})` : ""}\n${p.affiliateUrl}`
  );
  const dmBodyParts = [
    automation.productIntroText || automation.dmMessageText,
    ...(productLines.length > 0
      ? productLines
      : automation.dmLink
        ? [automation.dmLink]
        : []),
    automation.productClosingText,
  ].filter((part): part is string => Boolean(part && part.trim()));

  const previewText = dmBodyParts.join("\n\n").slice(0, 1000);

  if (automation.platform === "FACEBOOK") {
    const fbPage = automation.facebookPage;
    return {
      delivered: true,
      mode: "simulated" as const,
      recipientId: recipientIgId || fbPage?.pageId || "facebook_preview",
      messageId: null,
      previewText,
      note: fbPage
        ? `Preview rendered for Facebook Page "${fbPage.pageName}".`
        : "Preview rendered for Facebook Page.",
    };
  }

  const account = automation.instagramAccount;
  if (!account) {
    throw new AutomationError("Instagram account not found for automation", 404);
  }
  if (account.status === "NEEDS_RECONNECT") {
    throw new AutomationError(
      `Instagram account @${account.username} needs reconnection before sending test DMs`,
      400
    );
  }

  let accessToken: string;
  try {
    accessToken = decryptToken(
      account.encryptedAccessToken,
      env.META_TOKEN_ENCRYPTION_KEY
    );
  } catch {
    throw new AutomationError("Unable to decrypt Instagram access token", 400);
  }

  const targetRecipient = recipientIgId || account.instagramUserId;

  if (recipientIgId) {
    try {
      const apiResult = await metaGraphService.sendDirectMessage(
        account.instagramUserId,
        targetRecipient,
        previewText,
        accessToken
      );
      return {
        delivered: true,
        mode: "live" as const,
        recipientId: targetRecipient,
        messageId: apiResult.message_id ?? null,
        previewText,
      };
    } catch (err) {
      return {
        delivered: true,
        mode: "simulated" as const,
        recipientId: targetRecipient,
        messageId: null,
        previewText,
        note:
          err instanceof Error
            ? `Meta Graph API returned "${err.message}"; generated simulated preview instead.`
            : "Generated simulated test DM preview.",
      };
    }
  }

  return {
    delivered: true,
    mode: "simulated" as const,
    recipientId: targetRecipient,
    messageId: null,
    previewText,
    note: `Preview rendered for @${account.username}. Provide a test recipient IG-scoped ID to dispatch via Meta Graph API.`,
  };
}

export async function listFlaggedComments(
  userId: string,
  status?: "PENDING" | "APPROVED_AND_SENT" | "DISMISSED"
) {
  return prisma.flaggedComment.findMany({
    where: {
      instagramAccount: { userId },
      ...(status ? { status } : {}),
    },
    include: {
      automation: {
        select: { id: true, name: true, mediaId: true },
      },
      instagramAccount: {
        select: { id: true, username: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function approveFlaggedComment(userId: string, flaggedId: string) {
  const flagged = await prisma.flaggedComment.findFirst({
    where: {
      id: flaggedId,
      instagramAccount: { userId },
    },
    include: {
      automation: {
        select: { id: true, mediaId: true },
      },
    },
  });

  if (!flagged) {
    throw new AutomationError("Flagged comment not found", 404);
  }
  if (flagged.status !== "PENDING") {
    return flagged;
  }

  const outboxJobs: Array<{ id: string; actionType?: "PUBLIC_REPLY" | "HOOK_DM" }> = [];
  let executionId = "";
  let webhookEventId = "";

  await prisma.$transaction(async (tx) => {
    const we =
      flagged.platform === "FACEBOOK" && flagged.facebookPageId
        ? await tx.webhookEvent.upsert({
            where: {
              facebookPageId_commentId: {
                facebookPageId: flagged.facebookPageId,
                commentId: flagged.commentId,
              },
            },
            create: {
              platform: "FACEBOOK",
              facebookPageId: flagged.facebookPageId,
              commentId: flagged.commentId,
              mediaId: flagged.automation.mediaId ?? "manual_approve",
              commenterInstagramId: flagged.commenterInstagramId,
              commenterUsername: flagged.commenterHandle,
              commentText: flagged.commentText,
              eventPayload: { flaggedCommentId: flagged.id },
              status: "PROCESSING",
            },
            update: { status: "PROCESSING" },
            select: { id: true },
          })
        : await tx.webhookEvent.upsert({
            where: {
              instagramAccountId_commentId: {
                instagramAccountId: flagged.instagramAccountId ?? "",
                commentId: flagged.commentId,
              },
            },
            create: {
              platform: "INSTAGRAM",
              instagramAccountId: flagged.instagramAccountId,
              commentId: flagged.commentId,
              mediaId: flagged.automation.mediaId ?? "manual_approve",
              commenterInstagramId: flagged.commenterInstagramId,
              commenterUsername: flagged.commenterHandle,
              commentText: flagged.commentText,
              eventPayload: { flaggedCommentId: flagged.id },
              status: "PROCESSING",
            },
            update: { status: "PROCESSING" },
            select: { id: true },
          });
    webhookEventId = we.id;

    const execution = await tx.automationExecution.upsert({
      where: { webhookEventId: we.id },
      create: {
        automationId: flagged.automationId,
        webhookEventId: we.id,
        commenterIgsid: flagged.commenterInstagramId,
        commentReceivedAt: flagged.createdAt,
        status: "PENDING",
      },
      update: {},
      select: { id: true },
    });
    executionId = execution.id;

    await tx.deliveryAction.createMany({
      data: [
        { executionId, actionType: "PUBLIC_REPLY", status: "PENDING" },
        { executionId, actionType: "HOOK_DM", status: "PENDING" },
      ],
      skipDuplicates: true,
    });

    if (features.INDEPENDENT_ACTIONS) {
      for (const actionType of ["PUBLIC_REPLY", "HOOK_DM"] as const) {
        const ob = await tx.outboxEvent.upsert({
          where: {
            eventType_aggregateId: {
              eventType: "AUTOMATION_ACTION",
              aggregateId: `${executionId}:${actionType}`,
            },
          },
          create: {
            eventType: "AUTOMATION_ACTION",
            aggregateId: `${executionId}:${actionType}`,
            payload: {
              executionId,
              automationId: flagged.automationId,
              webhookEventId,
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
            aggregateId: executionId,
          },
        },
        create: {
          eventType: "AUTOMATION_EXECUTION",
          aggregateId: executionId,
          payload: {
            executionId,
            automationId: flagged.automationId,
            webhookEventId,
          },
          status: "PENDING",
        },
        update: {},
        select: { id: true },
      });
      outboxJobs.push({ id: ob.id });
    }

    await tx.flaggedComment.update({
      where: { id: flagged.id },
      data: { status: "APPROVED_AND_SENT" },
    });
  });

  for (const job of outboxJobs) {
    try {
      await enqueueAutomationExecution({
        executionId,
        automationId: flagged.automationId,
        webhookEventId,
        actionType: job.actionType,
      });
      await prisma.outboxEvent.update({
        where: { id: job.id },
        data: { status: "DISPATCHED", dispatchedAt: new Date() },
      });
    } catch {
      // Outbox dispatcher will retry
    }
  }

  return prisma.flaggedComment.findUnique({ where: { id: flagged.id } });
}

export async function dismissFlaggedComment(userId: string, flaggedId: string) {
  const flagged = await prisma.flaggedComment.findFirst({
    where: {
      id: flaggedId,
      instagramAccount: { userId },
    },
    select: { id: true },
  });

  if (!flagged) {
    throw new AutomationError("Flagged comment not found", 404);
  }

  return prisma.flaggedComment.update({
    where: { id: flagged.id },
    data: { status: "DISMISSED" },
  });
}

export async function listFaqHandoffs(
  userId: string,
  status?: "OPEN" | "RESOLVED"
) {
  return prisma.faqHandoff.findMany({
    where: {
      instagramAccount: { userId },
      ...(status ? { status } : {}),
    },
    include: {
      automation: { select: { id: true, name: true } },
      product: { select: { id: true, name: true } },
      instagramAccount: { select: { id: true, username: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function resolveFaqHandoff(userId: string, handoffId: string) {
  const handoff = await prisma.faqHandoff.findFirst({
    where: {
      id: handoffId,
      instagramAccount: { userId },
    },
    select: { id: true },
  });

  if (!handoff) {
    throw new AutomationError("FAQ handoff not found", 404);
  }

  return prisma.faqHandoff.update({
    where: { id: handoff.id },
    data: { status: "RESOLVED" },
  });
}

export function calculateAbStats(
  sentA: number,
  clicksA: number,
  sentB: number,
  clicksB: number
) {
  return {
    A: {
      dmsSent: sentA,
      clicks: clicksA,
      ctrPct: sentA > 0 ? Math.round((clicksA / sentA) * 1000) / 10 : 0,
    },
    B: {
      dmsSent: sentB,
      clicks: clicksB,
      ctrPct: sentB > 0 ? Math.round((clicksB / sentB) * 1000) / 10 : 0,
    },
  };
}

export async function getAbResults(userId: string, automationId: string) {
  const automation = await getAutomationById(userId, automationId);

  const [sentA, sentB, clicksA, clicksB] = await Promise.all([
    prisma.automationExecution.count({
      where: {
        automationId,
        abVariant: "A",
        OR: [{ dmSentAt: { not: null } }, { privateReplyStatus: "SUCCESS" }],
      },
    }),
    prisma.automationExecution.count({
      where: {
        automationId,
        abVariant: "B",
        OR: [{ dmSentAt: { not: null } }, { privateReplyStatus: "SUCCESS" }],
      },
    }),
    prisma.linkClick.count({
      where: { automationId, abVariant: "A" },
    }),
    prisma.linkClick.count({
      where: { automationId, abVariant: "B" },
    }),
  ]);

  return {
    automationId,
    abTestEnabled: automation.abTestEnabled,
    abWinner: automation.abWinner,
    variants: calculateAbStats(sentA, clicksA, sentB, clicksB),
  };
}

export async function applyAbWinner(
  userId: string,
  automationId: string,
  winner: "A" | "B"
) {
  const automation = await getAutomationById(userId, automationId);
  const variantB = automation.variantBConfig as
    | { dmMessage?: string; ctaLabel?: string; followGateMessage?: string }
    | null;

  return prisma.automation.update({
    where: { id: automationId },
    data: {
      abWinner: winner,
      abTestEnabled: false,
      ...(winner === "B" && variantB?.dmMessage
        ? { dmMessageText: variantB.dmMessage }
        : {}),
      ...(winner === "B" && variantB?.followGateMessage
        ? { followInstructionText: variantB.followGateMessage }
        : {}),
    },
  });
}

export async function duplicateAutomationToFacebook(
  userId: string,
  automationId: string,
  input: {
    facebookPageId: string;
    mediaId?: string | null;
    mediaPermalink?: string | null;
    facebookMediaType?: "POST" | "REEL" | null;
    name?: string;
  }
) {
  const [source, page] = await Promise.all([
    getAutomationById(userId, automationId),
    prisma.facebookPage.findFirst({
      where: { id: input.facebookPageId, userId },
      select: { id: true, pageName: true },
    }),
  ]);

  if (!page) {
    throw new AutomationError("Facebook Page not found", 404);
  }

  const normalizedMediaId = input.mediaId?.trim() || null;
  const targetMode = normalizedMediaId ? "SPECIFIC_POST" : "ALL_POSTS";

  if (normalizedMediaId) {
    const existing = await prisma.automation.findFirst({
      where: { facebookPageId: page.id, mediaId: normalizedMediaId },
      select: { id: true },
    });
    if (existing) {
      throw new AutomationError("An automation already exists for this Facebook post", 409);
    }
  }

  return prisma.automation.create({
    data: {
      platform: "FACEBOOK",
      instagramAccountId: null,
      facebookPageId: page.id,
      facebookMediaType: input.facebookMediaType ?? "POST",
      name: input.name?.trim() || `${source.name} (Facebook)`,
      targetMode,
      mediaId: normalizedMediaId,
      mediaPermalink: normalizedMediaId ? (input.mediaPermalink ?? null) : null,
      mediaType: null,
      triggerType: source.triggerType,
      triggerSurfaces: source.triggerSurfaces,
      keywordMatchMode: source.keywordMatchMode,
      keywordMatchLogic: source.keywordMatchLogic,
      keywords: source.keywords,
      intentDetectionEnabled: source.intentDetectionEnabled,
      customIntentPhrases: source.customIntentPhrases,
      excludedPhrases: source.excludedPhrases,
      publicReplyEnabled: source.publicReplyEnabled,
      publicReplyText: source.publicReplyText,
      publicReplyVariations: source.publicReplyVariations,
      dmMessageText: source.dmMessageText,
      dmLink: source.dmLink,
      productDeliveryMode: source.productDeliveryMode,
      carouselChoiceMode: source.carouselChoiceMode,
      productIntroText: source.productIntroText,
      productClosingText: source.productClosingText,
      deliveryMode: source.deliveryMode,
      buttonLabel: source.buttonLabel,
      cooldownSeconds: source.cooldownSeconds,
      dmMeFallbackEnabled: source.dmMeFallbackEnabled,
      followRequired: source.followRequired,
      followInstructionText: source.followInstructionText,
      followSuccessText: source.followSuccessText,
      followFallbackText: source.followFallbackText,
      followUpEnabled: source.followUpEnabled,
      followUpText: source.followUpText,
      faqAutoReplyEnabled: source.faqAutoReplyEnabled,
      faqHoldingReply: source.faqHoldingReply,
      similarSuggestionsEnabled: source.similarSuggestionsEnabled,
      unclickedFollowupDelayMinutes: source.unclickedFollowupDelayMinutes,
      spamFilterEnabled: source.spamFilterEnabled,
      hideSpamComments: source.hideSpamComments,
      abTestEnabled: source.abTestEnabled,
      variantBConfig: source.variantBConfig ?? undefined,
      multilingualEnabled: source.multilingualEnabled,
      localizedTemplates: source.localizedTemplates ?? undefined,
      templateId: source.templateId,
      status: "DRAFT",
      products:
        source.products.length > 0
          ? {
              create: source.products.map((p, idx) => ({
                affiliateProductId: p.affiliateProductId,
                name: p.name,
                imageUrl: p.imageUrl,
                affiliateUrl: p.affiliateUrl,
                price: p.price,
                discountPrice: p.discountPrice,
                description: p.description,
                couponCode: p.couponCode,
                brand: p.brand,
                ctaLabel: p.ctaLabel,
                sortOrder: idx,
              })),
            }
          : undefined,
    },
    include: {
      facebookPage: {
        select: { id: true, pageId: true, pageName: true },
      },
      products: { orderBy: { sortOrder: "asc" } },
    },
  });
}
