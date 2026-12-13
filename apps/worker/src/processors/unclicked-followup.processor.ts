import type { Job } from "bullmq";
import { prisma } from "@replyza/database";
import { decryptToken } from "@replyza/shared";
import { workerEnv } from "../config/env";
import type { UnclickedFollowupJobData } from "../queues/unclicked-followup.queue";
import { getSimilarProducts } from "../services/similar-products.service";
import { deliverProducts } from "../services/product-delivery.service";

export async function processUnclickedFollowupJob(
  job: Job<UnclickedFollowupJobData>
): Promise<"SENT" | "SKIPPED_CLICKED" | "SKIPPED"> {
  const { executionId } = job.data;

  const execution = await prisma.automationExecution.findUnique({
    where: { id: executionId },
    include: {
      webhookEvent: true,
      automation: {
        include: {
          instagramAccount: true,
          products: {
            orderBy: { sortOrder: "asc" },
            take: 1,
          },
        },
      },
    },
  });

  if (
    !execution ||
    execution.unclickedFollowupSentAt !== null ||
    !execution.automation.similarSuggestionsEnabled ||
    !execution.commenterIgsid
  ) {
    return "SKIPPED";
  }

  const since = execution.dmSentAt ?? execution.createdAt;
  const clickCount = await prisma.linkClick.count({
    where: {
      automationId: execution.automationId,
      clickedAt: { gte: since },
    },
  });

  if (clickCount > 0) {
    return "SKIPPED_CLICKED";
  }

  const primaryProductId = execution.automation.products[0]?.affiliateProductId;
  if (!primaryProductId) return "SKIPPED";

  const similar = await getSimilarProducts(primaryProductId, 3);
  if (similar.length === 0) return "SKIPPED";

  const igAccount = execution.automation.instagramAccount;
  if (!igAccount) return "SKIPPED";

  let accessToken: string;
  try {
    accessToken = decryptToken(
      igAccount.encryptedAccessToken,
      workerEnv.metaTokenEncryptionKey
    );
  } catch {
    return "SKIPPED";
  }

  // Claim atomically before sending to guarantee max 1 follow-up per execution
  const claimed = await prisma.automationExecution.updateMany({
    where: {
      id: execution.id,
      unclickedFollowupSentAt: null,
    },
    data: {
      unclickedFollowupSentAt: new Date(),
    },
  });

  if (claimed.count !== 1) {
    return "SKIPPED";
  }

  await deliverProducts({
    executionId: execution.id,
    automationId: execution.automation.id,
    instagramUserId: igAccount.instagramUserId,
    accessToken,
    isPrivateReply: false,
    recipientIgsid: execution.commenterIgsid,
    baseText: "Still looking? Here are similar picks you might love:",
    products: similar.map((s) => ({
      affiliateProductId: s.id,
      name: s.name,
      imageUrl: s.imageUrl,
      description: s.description,
      affiliateUrl: s.affiliateUrl,
      price: s.price,
      discountPrice: s.discountPrice,
      ctaLabel: s.ctaLabel,
      couponCode: s.couponCode,
      brand: s.brand,
      stockStatus: s.stockStatus,
    })),
    productDeliveryMode: "SINGLE_MESSAGE",
    baseContext: {
      firstName: execution.webhookEvent.commenterUsername,
      username: execution.webhookEvent.commenterUsername,
      keyword: execution.webhookEvent.commentText,
      link: similar[0]?.affiliateUrl,
    },
  });

  return "SENT";
}
