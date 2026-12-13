import type { RequestHandler } from "express";
import { prisma } from "@replyza/database";
import { env } from "../config/env";
import { facebookGraphService } from "../services/facebook-graph.service";
import { encryptToken, decryptToken } from "../utils/token-encryption";
import {
  createInstagramOAuthState,
  verifyInstagramOAuthState,
} from "../utils/instagram-oauth-state";
import { getWorkspaceOwnerId } from "../middleware/rbac.middleware";
import { isValidUuid } from "../utils/uuid";

function getFacebookRedirectUri(): string {
  const apiBase = env.PUBLIC_API_URL.replace(/\/+$/, "");
  return `${apiBase}/api/v1/facebook/oauth/callback`;
}

export const startFacebookOAuthController: RequestHandler = async (req, res, next) => {
  try {
    const ownerUserId = getWorkspaceOwnerId(req);
    const state = createInstagramOAuthState(ownerUserId);
    const redirectUri = getFacebookRedirectUri();

    const params = new URLSearchParams({
      client_id: env.META_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope: [
        "pages_show_list",
        "pages_read_engagement",
        "pages_manage_engagement",
        "pages_messaging",
        "pages_manage_metadata",
      ].join(","),
      response_type: "code",
    });

    const url = `https://www.facebook.com/${env.META_GRAPH_API_VERSION}/dialog/oauth?${params.toString()}`;
    res.status(200).json({ success: true, data: { url, authUrl: url } });
  } catch (err) {
    next(err);
  }
};

export const facebookOAuthCallbackController: RequestHandler = async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";

  if (!code || !state) {
    res.redirect(`${env.FRONTEND_URL}/instagram?fb_error=missing_code_or_state`);
    return;
  }

  const verified = verifyInstagramOAuthState(state);
  if (!verified) {
    res.redirect(`${env.FRONTEND_URL}/instagram?fb_error=invalid_state`);
    return;
  }

  try {
    const tokenRes = await facebookGraphService.exchangeCode(
      code,
      getFacebookRedirectUri()
    );
    const pages = await facebookGraphService.getManagedPages(tokenRes.access_token);

    let connected = 0;
    for (const page of pages) {
      if (!page.access_token) continue;
      const encryptedPageAccessToken = encryptToken(page.access_token);
      const sub = await facebookGraphService.subscribePageWebhooks(
        page.id,
        page.access_token
      );

      await prisma.facebookPage.upsert({
        where: {
          userId_pageId: {
            userId: verified.userId,
            pageId: page.id,
          },
        },
        create: {
          userId: verified.userId,
          pageId: page.id,
          pageName: page.name,
          pictureUrl: page.picture?.data?.url ?? null,
          encryptedPageAccessToken,
          webhookSubscribed: sub.success,
          isActive: true,
        },
        update: {
          pageName: page.name,
          pictureUrl: page.picture?.data?.url ?? null,
          encryptedPageAccessToken,
          webhookSubscribed: sub.success,
          isActive: true,
        },
      });
      connected++;
    }

    res.redirect(`${env.FRONTEND_URL}/instagram?fb_connected=${connected}`);
  } catch {
    res.redirect(`${env.FRONTEND_URL}/instagram?fb_error=oauth_failed`);
  }
};

export const listFacebookPagesController: RequestHandler = async (req, res, next) => {
  try {
    const pages = await prisma.facebookPage.findMany({
      where: { userId: getWorkspaceOwnerId(req), isActive: true },
      select: {
        id: true,
        pageId: true,
        pageName: true,
        pictureUrl: true,
        webhookSubscribed: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    res.status(200).json({ success: true, data: pages });
  } catch (err) {
    next(err);
  }
};

export const deleteFacebookPageController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid Facebook page ID" });
      return;
    }
    const existing = await prisma.facebookPage.findFirst({
      where: { id: req.params.id as string, userId: getWorkspaceOwnerId(req) },
      select: { id: true },
    });
    if (!existing) {
      res.status(404).json({ success: false, message: "Facebook page not found" });
      return;
    }
    await prisma.facebookPage.delete({ where: { id: existing.id } });
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
};

export const getFacebookPageMediaController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid Facebook page ID" });
      return;
    }
    const page = await prisma.facebookPage.findFirst({
      where: { id: req.params.id as string, userId: getWorkspaceOwnerId(req) },
      select: { pageId: true, encryptedPageAccessToken: true },
    });
    if (!page) {
      res.status(404).json({ success: false, message: "Facebook page not found" });
      return;
    }

    const token = decryptToken(page.encryptedPageAccessToken);
    const media = await facebookGraphService.getPageMedia(page.pageId, token);
    res.status(200).json({ success: true, data: media });
  } catch (err) {
    next(err);
  }
};
