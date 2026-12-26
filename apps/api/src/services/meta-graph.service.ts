import {
  MetaGraphClient,
  MetaGraphError,
  defaultMetaGraphClient,
  type MetaErrorCategory,
} from "@replyza/shared";
import { prisma } from "@replyza/database";
import { env } from "../config/env";
import { logger } from "../utils/logger";

export { MetaGraphError, type MetaErrorCategory };

export interface InstagramMediaItem {
  id: string;
  caption?: string;
  media_type: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM";
  media_product_type?: "FEED" | "REELS" | "STORY" | "AD";
  thumbnail_url?: string;
  media_url?: string;
  permalink?: string;
  timestamp: string;
}

export interface InstagramMediaResponse {
  data: InstagramMediaItem[];
  paging?: {
    cursors?: {
      before?: string;
      after?: string;
    };
    next?: string;
  };
}

export interface MetaTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
}

export interface MetaInstagramAccount {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
  followers_count?: number;
  media_count?: number;
}

export const INSTAGRAM_WEBHOOK_SUBSCRIBED_FIELDS = [
  "comments",
  "live_comments",
  "messages",
  "messaging_postbacks",
  "messaging_optins",
  "messaging_seen",
  "mentions",
] as const;

const unifiedMetaGraphClient = new MetaGraphClient({ apiVersion: "v27.0" });

export class MetaGraphService {
  constructor(
    private readonly client: MetaGraphClient = defaultMetaGraphClient,
    private readonly unifiedClient: MetaGraphClient = unifiedMetaGraphClient
  ) {}

  /**
   * Helper that checks if an error is an authentication error (Error 190) and marks
   * the account status in the database as NEEDS_RECONNECT.
   */
  public async handleAccountError(accountId: string, error: unknown): Promise<void> {
    if (error instanceof MetaGraphError && error.category === "AUTH_EXPIRED") {
      logger.warn(
        { accountId, code: error.code, subcode: error.subcode },
        "Instagram OAuth token expired or invalidated; flagging account as NEEDS_RECONNECT"
      );
      try {
        await prisma.instagramAccount.update({
          where: { id: accountId },
          data: { status: "NEEDS_RECONNECT" },
        });
      } catch (dbErr) {
        logger.error({ dbErr, accountId }, "Failed to update account status to NEEDS_RECONNECT");
      }
    }
  }

  /**
   * Exchange an OAuth authorization code for a short-lived, long-lived, or SUAT access token.
   */
  public async exchangeCode(code: string, redirectUri?: string): Promise<MetaTokenResponse> {
    const useUnifiedLogin = Boolean(env.META_UNIFIED_LOGIN_CONFIG_ID?.trim());
    const params: Record<string, string | undefined> = {
      client_id: env.META_APP_ID,
      client_secret: env.META_APP_SECRET,
      code,
      redirect_uri: redirectUri ?? env.META_REDIRECT_URI,
    };

    const targetClient = useUnifiedLogin ? this.unifiedClient : this.client;
    return targetClient.get<MetaTokenResponse>("oauth/access_token", params, "");
  }

  /**
   * Discover assigned Instagram professional accounts linked to the user's Meta/System User token.
   */
  public async getAssignedAccounts(accessToken: string): Promise<MetaInstagramAccount[]> {
    const useUnifiedLogin = Boolean(env.META_UNIFIED_LOGIN_CONFIG_ID?.trim());
    const targetClient = useUnifiedLogin ? this.unifiedClient : this.client;
    const fields = useUnifiedLogin
      ? "id,username,name,profile_picture_url,followers_count,media_count"
      : "id,username";
    const res = await targetClient.get<{ data?: MetaInstagramAccount[] }>(
      "me/assigned_instagram_accounts",
      { fields },
      accessToken
    );
    return res.data || [];
  }

  /**
   * Fetch paginated media items for an Instagram creator or business account.
   */
  public async getMedia(
    instagramUserId: string,
    accessToken: string,
    cursor?: string,
    limit = 24
  ): Promise<InstagramMediaResponse> {
    return this.client.get<InstagramMediaResponse>(
      `${instagramUserId}/media`,
      {
        fields: "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp",
        limit,
        after: cursor,
      },
      accessToken
    );
  }

  /**
   * Fetch metadata for a single Instagram media object (used for webhook lazy binding).
   */
  public async getMediaItem(
    mediaId: string,
    accessToken: string
  ): Promise<InstagramMediaItem> {
    return this.client.get<InstagramMediaItem>(
      encodeURIComponent(mediaId),
      {
        fields: "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp",
      },
      accessToken
    );
  }

  /**
   * Send a direct message to an Instagram-scoped recipient ID (used for Test DM).
   */
  public async sendDirectMessage(
    instagramUserId: string,
    recipientId: string,
    text: string,
    accessToken: string
  ): Promise<{ message_id?: string }> {
    return this.client.post<{ message_id?: string }>(
      `${encodeURIComponent(instagramUserId)}/messages`,
      {
        recipient: { id: recipientId },
        message: { text },
      },
      accessToken
    );
  }

  /**
   * Subscribe an account for Instagram webhook deliveries (comments, messages, postbacks, etc.).
   */
  public async subscribeWebhooks(
    instagramUserId: string,
    accessToken: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await this.client.post<{ success?: boolean }>(
        `${encodeURIComponent(instagramUserId)}/subscribed_apps`,
        new URLSearchParams({
          subscribed_fields: INSTAGRAM_WEBHOOK_SUBSCRIBED_FIELDS.join(","),
        }),
        accessToken
      );
      return { success: res.success ?? true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Webhook subscription failed",
      };
    }
  }
}

export const metaGraphService = new MetaGraphService();
