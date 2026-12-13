import { prisma } from "@replyza/database";
import { decryptToken } from "@replyza/shared";
import { workerEnv } from "../config/env";
import { checkUserFollowsBusiness } from "../services/instagram-graph.service";
import { deliverProducts } from "../services/product-delivery.service";

export async function runFollowUnlockPoll(): Promise<{
  expired: number;
  unlocked: number;
  requeued: number;
}> {
  const now = new Date();

  const expiredRes = await prisma.pendingFollowUnlock.updateMany({
    where: {
      status: "PENDING",
      expiresAt: { lte: now },
    },
    data: {
      status: "EXPIRED",
    },
  });

  const dueUnlocks = await prisma.pendingFollowUnlock.findMany({
    where: {
      status: "PENDING",
      nextCheckAt: { lte: now },
      expiresAt: { gt: now },
    },
    include: {
      instagramAccount: true,
      execution: {
        include: { webhookEvent: true },
      },
      automation: {
        include: {
          products: {
            orderBy: { sortOrder: "asc" },
            include: {
              affiliateProduct: {
                select: { stockStatus: true, outOfStockBehavior: true },
              },
            },
          },
        },
      },
    },
    take: 50,
  });

  let unlocked = 0;
  let requeued = 0;

  for (const item of dueUnlocks) {
    if (item.instagramAccount.status === "NEEDS_RECONNECT") {
      continue;
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(
        item.instagramAccount.encryptedAccessToken,
        workerEnv.metaTokenEncryptionKey
      );
    } catch {
      continue;
    }

    const followRes = await checkUserFollowsBusiness(
      item.recipientIgId,
      accessToken
    );

    if (followRes.outcome === "VERIFIED") {
      const claimed = await prisma.pendingFollowUnlock.updateMany({
        where: { id: item.id, status: "PENDING" },
        data: { status: "UNLOCKED", unlockedAt: now },
      });
      if (claimed.count !== 1) continue;

      const messageId = await deliverProducts({
        executionId: item.executionId,
        automationId: item.automationId,
        instagramUserId: item.instagramAccount.instagramUserId,
        accessToken,
        isPrivateReply: false,
        recipientIgsid: item.recipientIgId,
        baseText:
          item.automation.followSuccessText || item.automation.dmMessageText,
        dmLink: item.automation.dmLink,
        products: item.automation.products.map((p) => ({
          ...p,
          stockStatus: p.affiliateProduct?.stockStatus,
          outOfStockBehavior: p.affiliateProduct?.outOfStockBehavior,
        })),
        productDeliveryMode: item.automation.productDeliveryMode,
        carouselChoiceMode: item.automation.carouselChoiceMode,
        requestedProductIndex: item.requestedProductIndex,
        productIntroText: item.automation.productIntroText,
        productClosingText: item.automation.productClosingText,
        followUpEnabled: item.automation.followUpEnabled,
        followUpText: item.automation.followUpText,
        baseContext: {
          firstName: item.execution.webhookEvent.commenterUsername,
          username: item.execution.webhookEvent.commenterUsername,
          keyword: item.execution.webhookEvent.commentText,
          link: item.automation.dmLink,
        },
      });

      await prisma.automationExecution.update({
        where: { id: item.executionId },
        data: {
          status: "COMPLETED",
          followCheckStatus: "SUCCESS",
          followVerificationOutcome: "VERIFIED_AUTO_UNLOCK",
          conversationState: "COMPLETED",
          followCheckVerifiedAt: now,
          dmSentAt: now,
          metaFollowCheckReplyId: messageId,
          completedAt: now,
        },
      });

      unlocked++;
    } else {
      const nextAttempts = item.attempts + 1;
      const backoffMins = Math.min(2 * Math.pow(2, Math.min(nextAttempts, 4)), 30);
      await prisma.pendingFollowUnlock.update({
        where: { id: item.id },
        data: {
          attempts: nextAttempts,
          nextCheckAt: new Date(now.getTime() + backoffMins * 60_000),
        },
      });
      requeued++;
    }
  }

  return {
    expired: expiredRes.count,
    unlocked,
    requeued,
  };
}
