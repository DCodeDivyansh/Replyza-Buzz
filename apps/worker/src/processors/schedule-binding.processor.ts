import { Job } from "bullmq";
import { prisma } from "@replyza/database";
import {
  decryptToken,
  defaultMetaGraphClient,
  matchesScheduledMediaFilters,
  type BindableMediaCandidate,
} from "@replyza/shared";
import { workerEnv } from "../config/env";
import {
  scheduleBindingQueue,
  type ScheduleBindingJobData,
} from "../queues/schedule-binding.queue";
import { getFacebookPageMedia } from "../services/facebook-graph.service";

const BASE_POLL_INTERVAL_MS = 30_000;
const MAX_POLL_INTERVAL_MS = 60_000;

interface RecentMediaItem extends BindableMediaCandidate {
  permalink?: string;
  thumbnail_url?: string;
  media_url?: string;
}

async function recordBindingFailureAlert(
  userId: string,
  automationId: string,
  automationName: string,
  reason: string
) {
  await prisma.automation.updateMany({
    where: {
      id: automationId,
      mediaId: null,
    },
    data: {
      status: "EXPIRED",
      bindingStatus: "FAILED",
      bindingError: reason,
    },
  });

  const existing = await prisma.ownerAlert.findFirst({
    where: {
      userId,
      automationId,
      type: "BINDING_FAILED",
      resolvedAt: null,
    },
    select: { id: true },
  });

  if (!existing) {
    await prisma.ownerAlert.create({
      data: {
        userId,
        automationId,
        type: "BINDING_FAILED",
        title: `Auto-binding failed — ${automationName}`,
        message: reason,
      },
    });
  }
}

export async function processScheduleBindingJob(
  job: Job<ScheduleBindingJobData>
): Promise<"BOUND" | "EXPIRED" | "RESCHEDULED" | "SKIPPED"> {
  const { automationId } = job.data;
  const now = new Date();

  const automation = await prisma.automation.findUnique({
    where: { id: automationId },
    include: {
      instagramAccount: {
        select: {
          id: true,
          userId: true,
          instagramUserId: true,
          encryptedAccessToken: true,
          status: true,
        },
      },
      facebookPage: {
        select: {
          id: true,
          userId: true,
          pageId: true,
          pageName: true,
          encryptedPageAccessToken: true,
          isActive: true,
        },
      },
    },
  });

  if (
    !automation ||
    automation.status !== "SCHEDULED" ||
    automation.mediaId !== null ||
    automation.targetMode !== "SCHEDULED_TIME"
  ) {
    return "SKIPPED";
  }

  const activateAt = automation.scheduledActivateAt;
  if (!activateAt) {
    return "SKIPPED";
  }

  const windowEnd =
    automation.bindingWindowEndAt ??
    new Date(activateAt.getTime() + 30 * 60 * 1000);

  const isFacebook = automation.platform === "FACEBOOK";
  const ownerUserId =
    (isFacebook ? automation.facebookPage?.userId : automation.instagramAccount?.userId) ??
    null;

  if (!ownerUserId) {
    return "SKIPPED";
  }

  // If binding window has elapsed, mark EXPIRED + FAILED and notify owner.
  if (now.getTime() > windowEnd.getTime()) {
    await recordBindingFailureAlert(
      ownerUserId,
      automation.id,
      automation.name,
      `No matching ${isFacebook ? "Facebook" : "Instagram"} post was published before the scheduled binding window ended.`
    );
    return "EXPIRED";
  }

  let candidates: RecentMediaItem[] = [];
  let accessToken: string;

  if (isFacebook) {
    const fbPage = automation.facebookPage;
    if (!fbPage || !fbPage.isActive) {
      await recordBindingFailureAlert(
        ownerUserId,
        automation.id,
        automation.name,
        "Facebook Page needs reconnection before scheduled auto-binding can run."
      );
      return "SKIPPED";
    }
    try {
      accessToken = decryptToken(
        fbPage.encryptedPageAccessToken,
        workerEnv.metaTokenEncryptionKey
      );
    } catch {
      await recordBindingFailureAlert(
        ownerUserId,
        automation.id,
        automation.name,
        "Unable to decrypt Facebook Page access token during scheduled binding."
      );
      return "SKIPPED";
    }
    const fbItems = await getFacebookPageMedia(accessToken, fbPage.pageId, 5);
    candidates = fbItems.map((item) => ({
      id: item.id,
      media_product_type: item.mediaType === "REEL" ? "REELS" : "FEED",
      media_type: item.mediaType === "REEL" ? "VIDEO" : "IMAGE",
      permalink: item.permalinkUrl ?? undefined,
      thumbnail_url: item.thumbnailUrl ?? undefined,
      timestamp: item.createdTime,
      caption: item.caption ?? undefined,
    }));
  } else {
    const account = automation.instagramAccount;
    if (!account || account.status === "NEEDS_RECONNECT") {
      await recordBindingFailureAlert(
        ownerUserId,
        automation.id,
        automation.name,
        "Instagram account needs reconnection before scheduled auto-binding can run."
      );
      return "SKIPPED";
    }

    try {
      accessToken = decryptToken(
        account.encryptedAccessToken,
        workerEnv.metaTokenEncryptionKey
      );
    } catch {
      await recordBindingFailureAlert(
        ownerUserId,
        automation.id,
        automation.name,
        "Unable to decrypt Instagram access token during scheduled binding."
      );
      return "SKIPPED";
    }

    const res = await defaultMetaGraphClient.get<{ data?: RecentMediaItem[] }>(
      `${encodeURIComponent(account.instagramUserId)}/media`,
      {
        fields: "id,media_product_type,media_type,thumbnail_url,media_url,permalink,timestamp,caption",
        limit: 5,
      },
      accessToken
    );
    candidates = res.data ?? [];
  }
  const matched = candidates.find((item) =>
    matchesScheduledMediaFilters(item, automation, now)
  );

  if (matched) {
    const resolvedMediaType =
      matched.media_product_type === "REELS"
        ? "REELS"
        : matched.media_type ?? null;

    const bound = await prisma.automation.updateMany({
      where: {
        id: automation.id,
        status: "SCHEDULED",
        mediaId: null,
      },
      data: {
        mediaId: matched.id,
        mediaPermalink: matched.permalink ?? null,
        mediaType: isFacebook ? null : resolvedMediaType,
        facebookMediaType: isFacebook
          ? matched.media_product_type === "REELS"
            ? "REEL"
            : "POST"
          : undefined,
        boundMediaId: matched.id,
        boundMediaUrl: matched.permalink ?? null,
        boundThumbnailUrl: matched.thumbnail_url ?? matched.media_url ?? null,
        boundAt: now,
        bindingStatus: "BOUND",
        bindingError: null,
        status: "ACTIVE",
      },
    });

    if (bound.count === 1) {
      await prisma.ownerAlert.updateMany({
        where: {
          automationId: automation.id,
          type: "BINDING_FAILED",
          resolvedAt: null,
        },
        data: {
          resolvedAt: now,
          isRead: true,
        },
      }).catch(() => {});
    }

    return bound.count === 1 ? "BOUND" : "SKIPPED";
  }

  // Not published yet — schedule next short-window poll with gentle backoff if time remains.
  const remainingMs = windowEnd.getTime() - now.getTime();
  if (remainingMs <= 1_000) {
    await recordBindingFailureAlert(
      ownerUserId,
      automation.id,
      automation.name,
      `No matching ${isFacebook ? "Facebook" : "Instagram"} post was published before the scheduled binding window ended.`
    );
    return "EXPIRED";
  }

  const nextPollCount = (job.data.pollCount ?? 0) + 1;
  const backoffDelay = Math.min(
    Math.round(BASE_POLL_INTERVAL_MS * Math.pow(1.15, Math.min(nextPollCount - 1, 5))),
    MAX_POLL_INTERVAL_MS
  );
  const nextDelay = Math.min(backoffDelay, remainingMs);

  await scheduleBindingQueue.add(
    "poll-scheduled-binding",
    {
      automationId: automation.id,
      instagramAccountId: automation.instagramAccountId ?? automation.facebookPageId ?? "",
      pollCount: nextPollCount,
    },
    {
      jobId: `schedule-bind__${automation.id}__p${nextPollCount}`,
      delay: nextDelay,
    }
  );

  return "RESCHEDULED";
}
