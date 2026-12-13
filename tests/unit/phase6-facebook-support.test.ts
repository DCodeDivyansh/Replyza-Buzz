import { describe, expect, it } from "vitest";
import { normalizeFacebookMedia } from "../../apps/api/src/services/facebook-graph.service";
import {
  parseFacebookFeedCommentChange,
  parseFacebookMessagingEvent,
} from "../../apps/api/src/services/facebook-webhook.service";
import { createAutomationSchema } from "../../apps/api/src/validators/automation.validator";

describe("Phase 6: Facebook Posts & Reels Support", () => {
  describe("parseFacebookFeedCommentChange", () => {
    it("parses valid Facebook feed comment add events", () => {
      const parsed = parseFacebookFeedCommentChange(
        {
          field: "feed",
          value: {
            item: "comment",
            verb: "add",
            comment_id: "123_456",
            post_id: "111_222",
            message: "Price please!",
            created_time: 1734000000,
            from: { id: "user_999", name: "Riya" },
          },
        },
        "page_111"
      );

      expect(parsed).toEqual({
        commentId: "123_456",
        mediaId: "111_222",
        commenterId: "user_999",
        commenterName: "Riya",
        commentText: "Price please!",
      });
    });

    it("ignores comments authored by the Page itself to prevent loops", () => {
      const parsed = parseFacebookFeedCommentChange(
        {
          field: "feed",
          value: {
            item: "comment",
            verb: "add",
            comment_id: "123_456",
            post_id: "111_222",
            message: "Sent you a DM!",
            from: { id: "page_111", name: "Brand Page" },
          },
        },
        "page_111"
      );

      expect(parsed).toBeNull();
    });

    it("ignores non-add comment verbs and non-comment feed items", () => {
      expect(
        parseFacebookFeedCommentChange(
          {
            field: "feed",
            value: {
              item: "comment",
              verb: "remove",
              comment_id: "123_456",
              post_id: "111_222",
              message: "link",
              from: { id: "user_1", name: "A" },
            },
          },
          "page_111"
        )
      ).toBeNull();

      expect(
        parseFacebookFeedCommentChange(
          {
            field: "feed",
            value: {
              item: "reaction",
              verb: "add",
            },
          },
          "page_111"
        )
      ).toBeNull();
    });
  });

  describe("parseFacebookMessagingEvent", () => {
    it("parses Messenger quick replies, postbacks, and direct text", () => {
      const qr = parseFacebookMessagingEvent(
        {
          sender: { id: "psid_1" },
          recipient: { id: "page_111" },
          message: {
            mid: "mid_1",
            text: "Product 1",
            quick_reply: { payload: "SELECT_PRODUCT:auto1:prod1" },
          },
        },
        "page_111"
      );
      expect(qr).toEqual({
        senderId: "psid_1",
        messageId: "mid_1",
        text: "Product 1",
        payload: "SELECT_PRODUCT:auto1:prod1",
      });

      const pb = parseFacebookMessagingEvent(
        {
          sender: { id: "psid_2" },
          recipient: { id: "page_111" },
          postback: {
            mid: "mid_2",
            title: "Notify me",
            payload: "WATCH_PRODUCT:prod1:RESTOCK",
          },
        },
        "page_111"
      );
      expect(pb).toEqual({
        senderId: "psid_2",
        messageId: "mid_2",
        text: null,
        payload: "WATCH_PRODUCT:prod1:RESTOCK",
      });
    });

    it("ignores echo messages and Page-sent messages", () => {
      expect(
        parseFacebookMessagingEvent(
          {
            sender: { id: "psid_1" },
            message: { mid: "mid_echo", text: "hi", is_echo: true },
          },
          "page_111"
        )
      ).toBeNull();

      expect(
        parseFacebookMessagingEvent(
          {
            sender: { id: "page_111" },
            message: { mid: "mid_self", text: "hi" },
          },
          "page_111"
        )
      ).toBeNull();
    });
  });

  describe("normalizeFacebookMedia", () => {
    it("unifies Page Posts and Page Reels sorted newest first", () => {
      const media = normalizeFacebookMedia(
        [
          {
            id: "post_1",
            message: "Summer Kurta Collection",
            permalink_url: "https://facebook.com/post_1",
            full_picture: "https://cdn.example.com/post_1.jpg",
            created_time: "2026-12-10T10:00:00Z",
          },
        ],
        [
          {
            id: "reel_1",
            description: "Festive Reel",
            permalink_url: "https://facebook.com/reel/reel_1",
            picture: "https://cdn.example.com/reel_1.jpg",
            created_time: "2026-12-12T10:00:00Z",
          },
        ]
      );

      expect(media).toHaveLength(2);
      expect(media).toEqual(
        expect.arrayContaining([
          {
            id: "reel_1",
            mediaType: "REEL",
            caption: "Festive Reel",
            permalinkUrl: "https://facebook.com/reel/reel_1",
            thumbnailUrl: "https://cdn.example.com/reel_1.jpg",
            createdTime: "2026-12-12T10:00:00Z",
          },
          {
            id: "post_1",
            mediaType: "POST",
            caption: "Summer Kurta Collection",
            permalinkUrl: "https://facebook.com/post_1",
            thumbnailUrl: "https://cdn.example.com/post_1.jpg",
            createdTime: "2026-12-10T10:00:00Z",
          },
        ])
      );
    });
  });

  describe("createAutomationSchema platform validation", () => {
    const basePayload = {
      name: "FB Reel Automation",
      targetMode: "ALL_POSTS" as const,
      triggerType: "KEYWORD" as const,
      keywords: ["link"],
      publicReplyEnabled: true,
      publicReplyText: "Check your Messenger!",
      dmMessageText: "Here is your link!",
    };

    it("accepts FACEBOOK platform with facebookPageId and no instagramAccountId", () => {
      const parsed = createAutomationSchema.safeParse({
        ...basePayload,
        platform: "FACEBOOK",
        facebookPageId: "11111111-1111-4111-8111-111111111111",
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects FACEBOOK platform when facebookPageId is missing", () => {
      const parsed = createAutomationSchema.safeParse({
        ...basePayload,
        platform: "FACEBOOK",
      });
      expect(parsed.success).toBe(false);
    });

    it("rejects INSTAGRAM platform when instagramAccountId is missing", () => {
      const parsed = createAutomationSchema.safeParse({
        ...basePayload,
        platform: "INSTAGRAM",
      });
      expect(parsed.success).toBe(false);
    });
  });
});
