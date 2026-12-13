import { MetaGraphClient, defaultMetaGraphClient } from "@replyza/shared";
import { env } from "../config/env";

export interface FacebookManagedPage {
  id: string;
  name: string;
  access_token?: string;
  picture?: {
    data?: {
      url?: string;
    };
  };
}

export interface RawFacebookPost {
  id: string;
  message?: string;
  permalink_url?: string;
  full_picture?: string;
  created_time?: string;
}

export interface RawFacebookReel {
  id: string;
  description?: string;
  permalink_url?: string;
  picture?: string;
  created_time?: string;
}

export interface UnifiedFacebookMediaItem {
  id: string;
  mediaType: "POST" | "REEL";
  caption: string | null;
  permalinkUrl: string | null;
  thumbnailUrl: string | null;
  createdTime: string | null;
}

export function normalizeFacebookMedia(
  posts: RawFacebookPost[],
  reels: RawFacebookReel[]
): UnifiedFacebookMediaItem[] {
  const normalizedPosts: UnifiedFacebookMediaItem[] = posts.map((p) => ({
    id: p.id,
    mediaType: "POST",
    caption: p.message ?? null,
    permalinkUrl: p.permalink_url ?? null,
    thumbnailUrl: p.full_picture ?? null,
    createdTime: p.created_time ?? null,
  }));

  const normalizedReels: UnifiedFacebookMediaItem[] = reels.map((r) => ({
    id: r.id,
    mediaType: "REEL",
    caption: r.description ?? null,
    permalinkUrl: r.permalink_url ?? null,
    thumbnailUrl: r.picture ?? null,
    createdTime: r.created_time ?? null,
  }));

  return [...normalizedReels, ...normalizedPosts].sort((a, b) => {
    const ta = a.createdTime ? new Date(a.createdTime).getTime() : 0;
    const tb = b.createdTime ? new Date(b.createdTime).getTime() : 0;
    return tb - ta;
  });
}

export class FacebookGraphService {
  constructor(private readonly client: MetaGraphClient = defaultMetaGraphClient) {}

  public async exchangeCode(code: string, redirectUri: string): Promise<{ access_token: string }> {
    return this.client.get<{ access_token: string }>(
      "oauth/access_token",
      {
        client_id: env.META_APP_ID,
        client_secret: env.META_APP_SECRET,
        redirect_uri: redirectUri,
        code,
      },
      ""
    );
  }

  public async getManagedPages(userAccessToken: string): Promise<FacebookManagedPage[]> {
    const res = await this.client.get<{ data?: FacebookManagedPage[] }>(
      "me/accounts",
      { fields: "id,name,access_token,picture{url}" },
      userAccessToken
    );
    return res.data ?? [];
  }

  public async subscribePageWebhooks(
    pageId: string,
    pageAccessToken: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await this.client.post<{ success?: boolean }>(
        `${encodeURIComponent(pageId)}/subscribed_apps`,
        new URLSearchParams({
          subscribed_fields: "feed,messages,messaging_postbacks",
        }),
        pageAccessToken
      );
      return { success: res.success ?? true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "Facebook webhook subscription failed",
      };
    }
  }

  public async getPageMedia(
    pageId: string,
    pageAccessToken: string
  ): Promise<UnifiedFacebookMediaItem[]> {
    const [postsRes, reelsRes] = await Promise.all([
      this.client
        .get<{ data?: RawFacebookPost[] }>(
          `${encodeURIComponent(pageId)}/posts`,
          {
            fields: "id,message,permalink_url,full_picture,created_time",
            limit: 20,
          },
          pageAccessToken
        )
        .catch(() => ({ data: [] as RawFacebookPost[] })),
      this.client
        .get<{ data?: RawFacebookReel[] }>(
          `${encodeURIComponent(pageId)}/video_reels`,
          {
            fields: "id,description,permalink_url,picture,created_time",
            limit: 20,
          },
          pageAccessToken
        )
        .catch(() => ({ data: [] as RawFacebookReel[] })),
    ]);

    return normalizeFacebookMedia(postsRes.data ?? [], reelsRes.data ?? []);
  }

  public async sendMessengerMessage(
    pageId: string,
    recipientPsid: string,
    text: string,
    pageAccessToken: string
  ): Promise<{ message_id?: string }> {
    return this.client.post<{ message_id?: string }>(
      `${encodeURIComponent(pageId)}/messages`,
      {
        recipient: { id: recipientPsid },
        message: { text },
      },
      pageAccessToken
    );
  }
}

export const facebookGraphService = new FacebookGraphService();
