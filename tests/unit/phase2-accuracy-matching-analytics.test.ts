import { describe, expect, it } from "vitest";
import {
  classifyCommentIntent,
  extractRequestedProductIndex,
} from "../../apps/api/src/services/comment-intent.service";
import {
  calculatePriceChangePct,
  normalizeStockStatus,
  parseNumericPrice,
} from "../../apps/api/src/services/product-sync.service";
import {
  generateShortCode,
  parseAnalyticsRange,
} from "../../apps/api/src/services/analytics.service";

const baseConfig = {
  keywords: ["LINK"],
  keywordMatchMode: "CONTAINS",
  keywordMatchLogic: "ANY_KEYWORD",
  intentDetectionEnabled: true,
  customIntentPhrases: ["send outfit"],
  excludedPhrases: ["broken"],
};

describe("Phase 2 — Smart Comment Intent Detection", () => {
  it("matches Hinglish, pp, typos, custom phrases, and emoji-only buying signals", () => {
    expect(classifyCommentIntent("pp", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("link bhejo pls", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("price batao", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("lin k", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("linkkk plsss", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("priice?", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("send outfit", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("🙋‍♀️", baseConfig).outcome).toBe("MATCH");
    expect(classifyCommentIntent("🛍️", baseConfig).outcome).toBe("MATCH");
  });

  it("flags ambiguous or negative-context comments as AMBIGUOUS", () => {
    const bracelet = classifyCommentIntent("my link bracelet matches this", baseConfig);
    expect(bracelet.outcome).toBe("AMBIGUOUS");

    const notInterested = classifyCommentIntent("not interested in link", baseConfig);
    expect(notInterested.outcome).toBe("AMBIGUOUS");

    const excluded = classifyCommentIntent("your link is broken", baseConfig);
    expect(excluded.outcome).toBe("AMBIGUOUS");
  });

  it("returns NO_MATCH for unrelated comments", () => {
    expect(classifyCommentIntent("nice reel!", baseConfig).outcome).toBe("NO_MATCH");
  });
});

describe("Phase 2 — Numbered Carousel Comment Parsing", () => {
  it("extracts 1-based product index from comment text", () => {
    expect(extractRequestedProductIndex("LINK 2", 4)).toBe(2);
    expect(extractRequestedProductIndex("#3", 4)).toBe(3);
    expect(extractRequestedProductIndex("3rd one", 4)).toBe(3);
    expect(extractRequestedProductIndex("no 2", 4)).toBe(2);
    expect(extractRequestedProductIndex("2", 4)).toBe(2);
    expect(extractRequestedProductIndex("LINK 5", 3)).toBeNull();
    expect(extractRequestedProductIndex("love this!", 3)).toBeNull();
  });
});

describe("Phase 2 — Price & Stock Sync Calculations", () => {
  it("parses formatted prices and calculates percentage change accurately", () => {
    expect(parseNumericPrice("₹1,499")).toBe(1499);
    expect(parseNumericPrice("INR 599.50")).toBe(599.5);
    expect(calculatePriceChangePct("₹1,000", "₹1,250")).toBe(25);
    expect(calculatePriceChangePct("INR 500", "INR 520")).toBe(4);
  });

  it("normalizes schema.org availability strings to StockStatus", () => {
    expect(normalizeStockStatus("https://schema.org/InStock")).toBe("IN_STOCK");
    expect(normalizeStockStatus("https://schema.org/OutOfStock")).toBe("OUT_OF_STOCK");
    expect(normalizeStockStatus("SoldOut")).toBe("OUT_OF_STOCK");
    expect(normalizeStockStatus(null)).toBe("UNKNOWN");
  });
});

describe("Phase 2 — Tracked Link Short Code & Analytics Range", () => {
  it("generates unique URL-safe short codes and parses analytics ranges", () => {
    const code1 = generateShortCode();
    const code2 = generateShortCode();
    expect(code1.length).toBeGreaterThanOrEqual(6);
    expect(code1).not.toBe(code2);
    expect(/^[A-Za-z0-9_-]+$/.test(code1)).toBe(true);

    expect(parseAnalyticsRange("7d").range).toBe("7d");
    expect(parseAnalyticsRange("90d").range).toBe("90d");
    expect(parseAnalyticsRange("invalid").range).toBe("30d");
  });
});
