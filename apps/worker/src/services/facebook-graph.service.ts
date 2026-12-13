import {
  defaultMetaGraphClient,
  MetaGraphError,
  type MetaGraphErrorDetails,
} from "@replyza/shared";
import {
  MetaApiError,
  MetaApiUnknownOutcomeError,
} from "./instagram-graph.service";

interface FacebookApiResult {
  id?: string;
  message_id?: string;
  recipient_id?: string;
  success?: boolean;
}

export interface FacebookQuickReply {
  content_type: "text";
  title: string;
  payload: string;
}

export interface FacebookGenericElement {
  title: string;
  subtitle?: string;
  image_url?: string;
  default_action?: {
    type: "web_url";
    url: string;
  };
  buttons?: Array<{
    type: "web_url" | "postback";
    url?: string;
    title: string;
    payload?: string;
  }>;
}

export interface FacebookMessagePayload {
  text?: string;
  quick_replies?: FacebookQuickReply[];
  attachment?: {
    type: "template";
    payload: {
      template_type: "generic" | "button";
      text?: string;
      buttons?: Array<{
        type: "web_url" | "postback";
        url?: string;
        title: string;
        payload?: string;
      }>;
      elements?: FacebookGenericElement[];
    };
  };
}

export interface FacebookMediaListItem {
  id: string;
  mediaType: "POST" | "REEL";
  caption: string | null;
  permalinkUrl: string | null;
  thumbnailUrl: string | null;
  createdTime: string;
}

function handleFacebookGraphError(err: unknown, fallbackLabel: string): never {
  if (err instanceof MetaGraphError) {
    const details: MetaGraphErrorDetails = {
      message: err.message,
      code: err.code,
      error_subcode: err.subcode,
      fbtrace_id: err.fbtraceId,
    };
    if (err.category === "UNKNOWN_OUTCOME") {
      throw new MetaApiUnknownOutcomeError(err.message, err.statusCode, details);
    }
    throw new MetaApiError(
      err.message,
      err.statusCode || 500,
      details,
      err.category,
      err.isTransient,
      err.retryAfterMs
    );
  }
  const msg = err instanceof Error ? err.message : fallbackLabel;
  throw new MetaApiUnknownOutcomeError(msg);
}

/**
 * Send a Messenger Private Reply to a Facebook Page Post or Reel comment.
 * POST /{page-id}/messages with recipient: { comment_id }
 */
export async function sendFacebookPrivateReply(
  pageAccessToken: string,
  pageId: string,
  commentId: string,
  messagePayload: FacebookMessagePayload
): Promise<string> {
  try {
    const result = await defaultMetaGraphClient.post<FacebookApiResult>(
      `${pageId}/messages`,
      {
        recipient: { comment_id: commentId },
        message: messagePayload,
      },
      pageAccessToken
    );

    const id = result.message_id ?? result.id;
    if (!id) {
      throw new MetaApiUnknownOutcomeError(
        "Facebook private reply response missing message_id"
      );
    }
    return id;
  } catch (err) {
    if (err instanceof MetaApiUnknownOutcomeError) throw err;
    handleFacebookGraphError(err, "Facebook private reply failed");
  }
}

/**
 * Send a Messenger message to a PSID (follow-ups, carousel choice, restock alerts).
 */
export async function sendFacebookMessengerMessage(
  pageAccessToken: string,
  pageId: string,
  psid: string,
  messagePayload: FacebookMessagePayload
): Promise<string> {
  try {
    const result = await defaultMetaGraphClient.post<FacebookApiResult>(
      `${pageId}/messages`,
      {
        recipient: { id: psid },
        messaging_type: "RESPONSE",
        message: messagePayload,
      },
      pageAccessToken
    );

    const id = result.message_id ?? result.id;
    if (!id) {
      throw new MetaApiUnknownOutcomeError(
        "Facebook Messenger response missing message_id"
      );
    }
    return id;
  } catch (err) {
    if (err instanceof MetaApiUnknownOutcomeError) throw err;
    handleFacebookGraphError(err, "Facebook Messenger send failed");
  }
}

/**
 * Reply publicly to a Facebook Page Post/Reel comment.
 */
export async function replyToFacebookComment(
  pageAccessToken: string,
  commentId: string,
  message: string
): Promise<string> {
  try {
    const body = new URLSearchParams({ message });
    const result = await defaultMetaGraphClient.post<FacebookApiResult>(
      `${commentId}/comments`,
      body,
      pageAccessToken
    );

    if (!result.id) {
      throw new MetaApiUnknownOutcomeError(
        "Facebook comment reply response missing id"
      );
    }
    return result.id;
  } catch (err) {
    if (err instanceof MetaApiUnknownOutcomeError) throw err;
    handleFacebookGraphError(err, "Facebook public comment reply failed");
  }
}

/**
 * Hide a spam or abusive Facebook comment.
 */
export async function hideFacebookComment(
  pageAccessToken: string,
  commentId: string
): Promise<void> {
  try {
    const body = new URLSearchParams({ is_hidden: "true" });
    await defaultMetaGraphClient.post<FacebookApiResult>(
      `${commentId}`,
      body,
      pageAccessToken
    );
  } catch (err) {
    handleFacebookGraphError(err, "Facebook hide comment failed");
  }
}

/**
 * Fetch recent Facebook Page Posts & Reels for scheduled binding polling.
 */
export async function getFacebookPageMedia(
  pageAccessToken: string,
  pageId: string,
  limit = 10
): Promise<FacebookMediaListItem[]> {
  const [postsRes, reelsRes] = await Promise.all([
    defaultMetaGraphClient
      .get<{
        data?: Array<{
          id: string;
          message?: string;
          permalink_url?: string;
          full_picture?: string;
          created_time?: string;
        }>;
      }>(
        `${pageId}/posts`,
        { fields: "id,message,permalink_url,full_picture,created_time", limit },
        pageAccessToken
      )
      .catch(() => ({ data: [] })),
    defaultMetaGraphClient
      .get<{
        data?: Array<{
          id: string;
          description?: string;
          permalink_url?: string;
          thumbnails?: { data?: Array<{ uri?: string }> };
          updated_time?: string;
        }>;
      }>(
        `${pageId}/video_reels`,
        { fields: "id,description,permalink_url,thumbnails,updated_time", limit },
        pageAccessToken
      )
      .catch(() => ({ data: [] })),
  ]);

  const items: FacebookMediaListItem[] = [];
  for (const p of postsRes.data ?? []) {
    if (!p.id) continue;
    items.push({
      id: p.id,
      mediaType: "POST",
      caption: p.message ?? null,
      permalinkUrl: p.permalink_url ?? null,
      thumbnailUrl: p.full_picture ?? null,
      createdTime: p.created_time ?? new Date().toISOString(),
    });
  }
  for (const r of reelsRes.data ?? []) {
    if (!r.id) continue;
    items.push({
      id: r.id,
      mediaType: "REEL",
      caption: r.description ?? null,
      permalinkUrl: r.permalink_url ?? null,
      thumbnailUrl: r.thumbnails?.data?.[0]?.uri ?? null,
      createdTime: r.updated_time ?? new Date().toISOString(),
    });
  }

  return items.sort(
    (a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime()
  );
}
