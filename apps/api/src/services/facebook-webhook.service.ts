import { prisma } from "@replyza/database";
import { matchAndQueueAutomation } from "./automation-matcher.service";
import { facebookGraphService } from "./facebook-graph.service";
import { decryptToken } from "../utils/token-encryption";
import { isValidUuid } from "../utils/uuid";

type UnknownRecord = Record<string, unknown>;

function isRecord(val: unknown): val is UnknownRecord {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === "string" && val.trim().length > 0;
}

export interface ParsedFacebookFeedComment {
  commentId: string;
  mediaId: string;
  commenterId: string;
  commenterName: string | null;
  commentText: string;
}

export function parseFacebookFeedCommentChange(
  rawChange: unknown,
  pageId: string
): ParsedFacebookFeedComment | null {
  if (!isRecord(rawChange) || rawChange.field !== "feed" || !isRecord(rawChange.value)) {
    return null;
  }

  const v = rawChange.value;
  if (v.item !== "comment" || v.verb !== "add") {
    return null;
  }

  const from = isRecord(v.from) ? v.from : null;
  const commenterId = from && isNonEmptyString(from.id) ? from.id : null;
  // Ignore comments made by the Page itself to prevent loops
  if (!commenterId || commenterId === pageId) {
    return null;
  }

  const commentId = isNonEmptyString(v.comment_id) ? v.comment_id : null;
  const mediaId = isNonEmptyString(v.post_id)
    ? v.post_id
    : isNonEmptyString(v.video_id)
      ? v.video_id
      : null;
  const commentText = isNonEmptyString(v.message) ? v.message : null;

  if (!commentId || !mediaId || !commentText) {
    return null;
  }

  return {
    commentId,
    mediaId,
    commenterId,
    commenterName: from && isNonEmptyString(from.name) ? from.name : null,
    commentText,
  };
}

export interface ParsedFacebookMessaging {
  senderId: string;
  messageId: string;
  text: string | null;
  payload: string | null;
}

export function parseFacebookMessagingEvent(
  rawMsg: unknown,
  pageId: string
): ParsedFacebookMessaging | null {
  if (!isRecord(rawMsg)) return null;
  const msg = isRecord(rawMsg.message) ? rawMsg.message : null;
  if (msg && msg.is_echo === true) return null;

  const sender = isRecord(rawMsg.sender) ? rawMsg.sender : null;
  const senderId = sender && isNonEmptyString(sender.id) ? sender.id : null;
  if (!senderId || senderId === pageId) return null;

  let text: string | null = null;
  let payload: string | null = null;
  let messageId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (msg) {
    if (isNonEmptyString(msg.mid)) messageId = msg.mid;
    if (isNonEmptyString(msg.text)) text = msg.text;
    if (isRecord(msg.quick_reply) && isNonEmptyString(msg.quick_reply.payload)) {
      payload = msg.quick_reply.payload;
    }
  } else if (isRecord(rawMsg.postback) && isNonEmptyString(rawMsg.postback.payload)) {
    payload = rawMsg.postback.payload;
    if (isNonEmptyString(rawMsg.postback.mid)) messageId = rawMsg.postback.mid;
  }

  if (!text && !payload) return null;

  return { senderId, messageId, text, payload };
}

export async function processFacebookWebhookPayload(payload: UnknownRecord) {
  if (payload.object !== "page" || !Array.isArray(payload.entry)) {
    return { saved: 0, ignored: 1 };
  }

  let saved = 0;
  let ignored = 0;

  for (const rawEntry of payload.entry) {
    if (!isRecord(rawEntry) || !isNonEmptyString(rawEntry.id)) {
      ignored++;
      continue;
    }

    const pageId = rawEntry.id;
    const fbPage = await prisma.facebookPage.findFirst({
      where: { pageId, isActive: true },
      select: { id: true, userId: true, pageId: true, encryptedPageAccessToken: true },
    });

    if (!fbPage) {
      ignored++;
      continue;
    }

    // 1. Process Feed Comments (Posts & Reels)
    if (Array.isArray(rawEntry.changes)) {
      for (const rawChange of rawEntry.changes) {
        const parsed = parseFacebookFeedCommentChange(rawChange, pageId);
        if (!parsed) {
          ignored++;
          continue;
        }

        const event = await prisma.webhookEvent.upsert({
          where: {
            facebookPageId_commentId: {
              facebookPageId: fbPage.id,
              commentId: parsed.commentId,
            },
          },
          create: {
            platform: "FACEBOOK",
            facebookPageId: fbPage.id,
            commentId: parsed.commentId,
            mediaId: parsed.mediaId,
            commenterInstagramId: parsed.commenterId,
            commenterUsername: parsed.commenterName,
            commentText: parsed.commentText,
            eventPayload: JSON.parse(JSON.stringify(rawChange)),
            status: "RECEIVED",
          },
          update: {},
          select: {
            id: true,
            facebookPageId: true,
            mediaId: true,
            commenterInstagramId: true,
            commentText: true,
          },
        });

        await matchAndQueueAutomation(event.id, {
          id: event.id,
          platform: "FACEBOOK",
          instagramAccountId: "",
          facebookPageId: fbPage.id,
          mediaId: event.mediaId,
          commenterInstagramId: event.commenterInstagramId,
          commentText: event.commentText,
          triggerSurface: "POST_REEL_COMMENT",
        });
        saved++;
      }
    }

    // 2. Process Messenger Replies & Postbacks
    if (Array.isArray(rawEntry.messaging)) {
      for (const rawMsg of rawEntry.messaging) {
        const parsed = parseFacebookMessagingEvent(rawMsg, pageId);
        if (!parsed) {
          ignored++;
          continue;
        }

        if (parsed.payload && parsed.payload.startsWith("WATCH_PRODUCT:")) {
          const parts = parsed.payload.slice("WATCH_PRODUCT:".length).split(":");
          const productId = parts[0];
          const watchType =
            parts[1] === "PRICE_DROP"
              ? "PRICE_DROP"
              : parts[1] === "BOTH"
                ? "BOTH"
                : "RESTOCK";

          if (productId && isValidUuid(productId)) {
            await prisma.productWatchSubscription.upsert({
              where: {
                productId_recipientIgId_watchType: {
                  productId,
                  recipientIgId: parsed.senderId,
                  watchType,
                },
              },
              create: {
                platform: "FACEBOOK",
                productId,
                facebookPageId: fbPage.id,
                recipientIgId: parsed.senderId,
                watchType,
                status: "ACTIVE",
              },
              update: {
                status: "ACTIVE",
                notifiedAt: null,
              },
            });

            try {
              const token = decryptToken(fbPage.encryptedPageAccessToken);
              await facebookGraphService.sendMessengerMessage(
                fbPage.pageId,
                parsed.senderId,
                "You're on the list! We'll message you as soon as this restocks or drops in price.",
                token
              );
            } catch {
              // Best-effort confirmation
            }
            saved++;
            continue;
          }
        }

        if (parsed.text) {
          const we = await prisma.webhookEvent.upsert({
            where: {
              facebookPageId_commentId: {
                facebookPageId: fbPage.id,
                commentId: `fb_dm:${parsed.messageId}`,
              },
            },
            create: {
              platform: "FACEBOOK",
              facebookPageId: fbPage.id,
              commentId: `fb_dm:${parsed.messageId}`,
              mediaId: "DIRECT_DM",
              commenterInstagramId: parsed.senderId,
              commentText: parsed.text,
              eventPayload: JSON.parse(JSON.stringify(rawMsg)),
              status: "RECEIVED",
            },
            update: {},
            select: {
              id: true,
              mediaId: true,
              commenterInstagramId: true,
              commentText: true,
            },
          });

          await matchAndQueueAutomation(we.id, {
            id: we.id,
            platform: "FACEBOOK",
            instagramAccountId: "",
            facebookPageId: fbPage.id,
            mediaId: we.mediaId,
            commenterInstagramId: we.commenterInstagramId,
            commentText: we.commentText,
            triggerSurface: "DIRECT_DM",
          });
          saved++;
        }
      }
    }
  }

  return { saved, ignored };
}
