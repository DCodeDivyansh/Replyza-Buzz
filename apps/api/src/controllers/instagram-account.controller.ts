import type { RequestHandler } from "express";
import { z } from "zod";
import { prisma } from "@replyza/database";
import { logger } from "../utils/logger";
import { decryptToken } from "../utils/token-encryption";
import { subscribeInstagramAccount } from "../services/instagram-oauth.service";
import { metaGraphService, MetaGraphError } from "../services/meta-graph.service";
import { getWorkspaceOwnerId } from "../middleware/rbac.middleware";
import { isValidUuid } from "../utils/uuid";

/**
 * List connected Instagram accounts for the authenticated user.
 * Meta Documentation Reference:
 * https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-login-for-instagram
 */
export const listInstagramAccounts: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;

    const accounts = await prisma.instagramAccount.findMany({
      where: { userId },
      select: {
        id: true,
        instagramUserId: true,
        username: true,
        status: true,
        webhookSubscribed: true,
        webhookSubscribedAt: true,
        webhookSubscriptionError: true,
        tokenExpiresAt: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    res.status(200).json({
      success: true,
      data: accounts,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Re-subscribes an Instagram account or linked Page to Meta webhooks.
 * Meta Documentation Reference:
 * https://developers.facebook.com/documentation/instagram-platform/webhooks
 */
export const subscribeAccount: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const accountId = req.params.id as string;

    if (!isValidUuid(accountId)) {
      res.status(400).json({
        success: false,
        message: "Invalid Instagram account ID format",
      });
      return;
    }

    const account = await prisma.instagramAccount.findFirst({
      where: { id: accountId, userId },
    });

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Instagram account not found",
      });
      return;
    }

    const decryptedToken = decryptToken(account.encryptedAccessToken);

    const subResult = await subscribeInstagramAccount(
      account.instagramUserId,
      decryptedToken
    );

    if (!subResult.success) {
      const errorMsg = subResult.error || "Failed to subscribe account to webhooks";
      const isTokenError = errorMsg.toLowerCase().includes("access token") || errorMsg.includes("190");

      await prisma.instagramAccount.update({
        where: { id: accountId },
        data: {
          webhookSubscribed: false,
          webhookSubscriptionError: errorMsg,
          ...(isTokenError ? { status: "NEEDS_RECONNECT" } : {}),
        },
      });

      res.status(502).json({
        success: false,
        message: errorMsg,
      });
      return;
    }

    const updated = await prisma.instagramAccount.update({
      where: { id: accountId },
      data: {
        webhookSubscribed: true,
        webhookSubscribedAt: new Date(),
        webhookSubscriptionError: null,
      },
      select: {
        id: true,
        instagramUserId: true,
        username: true,
        status: true,
        webhookSubscribed: true,
        webhookSubscribedAt: true,
        webhookSubscriptionError: true,
      },
    });

    res.status(200).json({
      success: true,
      message: "Successfully subscribed to Instagram webhooks",
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Disconnect (delete) a connected Instagram account for the authenticated user.
 */
export const deleteInstagramAccount: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const accountId = req.params.id as string;

    if (!isValidUuid(accountId)) {
      res.status(400).json({
        success: false,
        message: "Invalid Instagram account ID format",
      });
      return;
    }

    const account = await prisma.instagramAccount.findFirst({
      where: { id: accountId, userId },
    });

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Instagram account not found",
      });
      return;
    }

    await prisma.instagramAccount.delete({
      where: { id: accountId },
    });

    logger.info(
      { userId, accountId, instagramUserId: account.instagramUserId },
      "Instagram account disconnected"
    );

    res.status(200).json({
      success: true,
      message: "Instagram account disconnected successfully",
    });
  } catch (error) {
    next(error);
  }
};

const sendAccountDmSchema = z.object({
  recipientIgsid: z.string().trim().min(1, "Recipient IGSID is required"),
  message: z.string().trim().min(1, "Message is required").max(1000, "Message must be 1000 characters or less"),
});

export const sendAccountDirectMessage: RequestHandler = async (req, res, next) => {
  try {
    const ownerUserId = getWorkspaceOwnerId(req);
    const accountId = req.params.id as string;

    if (!isValidUuid(accountId)) {
      res.status(400).json({
        success: false,
        message: "Invalid Instagram account ID format",
      });
      return;
    }

    const parsed = sendAccountDmSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid direct message payload",
      });
      return;
    }

    const account = await prisma.instagramAccount.findFirst({
      where: { id: accountId, userId: ownerUserId },
      select: {
        id: true,
        instagramUserId: true,
        username: true,
        status: true,
        encryptedAccessToken: true,
      },
    });

    if (!account) {
      res.status(404).json({
        success: false,
        message: "Instagram account not found",
      });
      return;
    }

    if (account.status === "NEEDS_RECONNECT") {
      res.status(400).json({
        success: false,
        message: `Instagram account @${account.username || account.instagramUserId} needs reconnection before sending DMs`,
      });
      return;
    }

    let accessToken: string;
    try {
      accessToken = decryptToken(account.encryptedAccessToken);
    } catch {
      res.status(400).json({
        success: false,
        message: "Unable to decrypt Instagram access token",
      });
      return;
    }

    try {
      const apiResult = await metaGraphService.sendDirectMessage(
        account.instagramUserId,
        parsed.data.recipientIgsid,
        parsed.data.message,
        accessToken
      );

      res.status(200).json({
        success: true,
        data: {
          messageId: apiResult.message_id ?? null,
          recipientIgsid: parsed.data.recipientIgsid,
        },
      });
    } catch (err) {
      const statusCode =
        err instanceof MetaGraphError && err.statusCode && err.statusCode >= 400
          ? 502
          : 502;
      res.status(statusCode).json({
        success: false,
        message:
          err instanceof Error
            ? err.message
            : "Failed to send direct message via Meta Graph API",
      });
    }
  } catch (error) {
    next(error);
  }
};
