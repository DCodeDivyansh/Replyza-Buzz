import { describe, expect, it } from "vitest";
import { detectCommentLanguage } from "../../apps/api/src/services/language-detect.service";
import { isSpamComment } from "../../apps/api/src/services/comment-intent.service";
import { calculateAbStats } from "../../apps/api/src/services/automation.service";
import {
  detectCommentChangeSurface,
  detectMessagingSurface,
} from "../../apps/api/src/services/instagram-webhook.service";
import {
  assignAbVariant,
  pickNextPublicReplyVariation,
} from "../../apps/worker/src/processors/automation.processor";
import { shouldNotifyWatchers } from "../../apps/worker/src/processors/product-sync.processor";

describe("Phase 4 — Multilingual Language Detection", () => {
  it("detects English, Hindi (Devanagari), and Hinglish comments", () => {
    expect(detectCommentLanguage("Please send me the link!")).toBe("en");
    expect(detectCommentLanguage("लिंक भेज दो प्लीज")).toBe("hi");
    expect(detectCommentLanguage("didi ye wala kurta link bhejo pls")).toBe("hinglish");
    expect(detectCommentLanguage("iska price batao")).toBe("hinglish");
  });
});

describe("Phase 4 — Spam Detection & Non-Repeating Public Reply Rotation", () => {
  it("flags promo links, follow-me spam, and collab spam", () => {
    expect(isSpamComment("follow me for free followers").isSpam).toBe(true);
    expect(isSpamComment("check my bio for deals").isSpam).toBe(true);
    expect(isSpamComment("dm for collab https://spam.example.com").isSpam).toBe(true);
    expect(isSpamComment("Link please! Love this outfit").isSpam).toBe(false);
  });

  it("rotates through public reply variations without repeating consecutive replies", () => {
    const variations = ["Check your DM!", "Sent! ✨", "Link sent!"];
    const r1 = pickNextPublicReplyVariation(variations, "Fallback", -1);
    const r2 = pickNextPublicReplyVariation(variations, "Fallback", r1.nextIndex);
    const r3 = pickNextPublicReplyVariation(variations, "Fallback", r2.nextIndex);
    const r4 = pickNextPublicReplyVariation(variations, "Fallback", r3.nextIndex);

    expect([r1.text, r2.text, r3.text]).toEqual(variations);
    expect(r1.text).not.toBe(r2.text);
    expect(r2.text).not.toBe(r3.text);
    expect(r4.text).toBe(r1.text);
  });
});

describe("Phase 4 — A/B Variant Split & CTR Calculation", () => {
  it("assigns deterministic A/B variants and calculates CTR", () => {
    const v1 = assignAbVariant("exec-101");
    const v2 = assignAbVariant("exec-101");
    expect(v1).toBe(v2);
    expect(["A", "B"]).toContain(v1);

    const stats = calculateAbStats(100, 25, 100, 40);
    expect(stats.A.ctrPct).toBe(25);
    expect(stats.B.ctrPct).toBe(40);
  });
});

describe("Phase 4 — Multi-Surface Webhook Normalization", () => {
  it("detects STORY_REPLY, DIRECT_DM, LIVE_COMMENT, AD_COMMENT, and POST_REEL_COMMENT", () => {
    expect(
      detectMessagingSurface({
        message: { text: "link", reply_to: { story: { id: "story_1" } } },
      })
    ).toBe("STORY_REPLY");

    expect(
      detectMessagingSurface({
        message: { text: "link" },
      })
    ).toBe("DIRECT_DM");

    expect(detectCommentChangeSurface("live_comments", { text: "link" })).toBe("LIVE_COMMENT");
    expect(detectCommentChangeSurface("comments", { text: "link", ad_id: "ad_123" })).toBe("AD_COMMENT");
    expect(detectCommentChangeSurface("comments", { text: "link" })).toBe("POST_REEL_COMMENT");
  });
});

describe("Phase 4 — Restock & Price-Drop Watch Evaluation", () => {
  it("triggers restock and price-drop watcher notifications accurately", () => {
    expect(shouldNotifyWatchers("OUT_OF_STOCK", "IN_STOCK", 1000, 1000, 10)).toEqual({
      notifyRestock: true,
      notifyPriceDrop: false,
    });

    expect(shouldNotifyWatchers("IN_STOCK", "IN_STOCK", 1000, 800, 10)).toEqual({
      notifyRestock: false,
      notifyPriceDrop: true,
    });

    expect(shouldNotifyWatchers("IN_STOCK", "IN_STOCK", 1000, 950, 10)).toEqual({
      notifyRestock: false,
      notifyPriceDrop: false,
    });
  });
});
