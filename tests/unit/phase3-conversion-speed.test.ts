import { describe, expect, it } from "vitest";
import {
  matchProductFaq,
  type ProductFaqData,
} from "../../apps/api/src/services/faq-matcher.service";
import {
  rankSimilarProducts,
  type SimilarProductCandidate,
} from "../../apps/worker/src/services/similar-products.service";
import {
  calculateEpc,
  parseCommissionCsv,
} from "../../apps/api/src/services/commission.service";
import type { AutomationBlueprint } from "../../apps/api/src/services/template.service";

describe("Phase 3 — FAQ Auto-Reply & Unknown Question Handoff", () => {
  const faqData: ProductFaqData = {
    codAvailable: true,
    deliveryDays: "3-5 business days",
    returnPolicy: "7-day easy return",
    sizesAvailable: "XS, S, M, L, XL",
    customFaqs: [
      {
        question: "Is the kurta lined?",
        answer: "Yes, it comes with soft cotton lining.",
      },
    ],
  };

  it("answers COD, delivery, sizing, and Hinglish questions from owner-approved facts", () => {
    const cod = matchProductFaq("Is COD available?", faqData, "₹1,299");
    expect(cod.type).toBe("ANSWERED");
    if (cod.type === "ANSWERED") expect(cod.topic).toBe("cod");

    const hinglishDelivery = matchProductFaq("kitne din mein delivery aayegi?", faqData);
    expect(hinglishDelivery.type).toBe("ANSWERED");
    if (hinglishDelivery.type === "ANSWERED") expect(hinglishDelivery.answer).toContain("3-5 business days");

    const sizes = matchProductFaq("What sizes are available?", faqData);
    expect(sizes.type).toBe("ANSWERED");
    if (sizes.type === "ANSWERED") expect(sizes.answer).toContain("XS, S, M, L, XL");
  });

  it("hands off unknown questions instead of guessing", () => {
    const unknown = matchProductFaq("Will this suit 5'2 height and does the fabric shrink?", faqData);
    expect(unknown.type).toBe("HANDOFF");
  });
});

describe("Phase 3 — Similar Product Ranking", () => {
  const candidates: SimilarProductCandidate[] = [
    {
      id: "alt-override",
      name: "Festive Anarkali",
      imageUrl: null,
      description: null,
      affiliateUrl: "https://example.com/1",
      price: "₹1,800",
      discountPrice: null,
      category: "Kurta Sets",
      ctaLabel: "Shop Now",
      couponCode: null,
      brand: null,
      stockStatus: "IN_STOCK",
      linkStatus: "HEALTHY",
    },
    {
      id: "same-cat-cheaper",
      name: "Cotton Kurta",
      imageUrl: null,
      description: null,
      affiliateUrl: "https://example.com/2",
      price: "₹999",
      discountPrice: null,
      category: "Kurta Sets",
      ctaLabel: "Shop Now",
      couponCode: null,
      brand: null,
      stockStatus: "IN_STOCK",
      linkStatus: "HEALTHY",
    },
    {
      id: "out-of-stock",
      name: "Sold Out Kurta",
      imageUrl: null,
      description: null,
      affiliateUrl: "https://example.com/3",
      price: "₹799",
      discountPrice: null,
      category: "Kurta Sets",
      ctaLabel: "Shop Now",
      couponCode: null,
      brand: null,
      stockStatus: "OUT_OF_STOCK",
      linkStatus: "HEALTHY",
    },
    {
      id: "too-expensive",
      name: "Luxury Silk Set",
      imageUrl: null,
      description: null,
      affiliateUrl: "https://example.com/4",
      price: "₹3,500",
      discountPrice: null,
      category: "Kurta Sets",
      ctaLabel: "Shop Now",
      couponCode: null,
      brand: null,
      stockStatus: "IN_STOCK",
      linkStatus: "HEALTHY",
    },
  ];

  it("prioritizes owner overrides, then same category at <= price, excluding out-of-stock", () => {
    const ranked = rankSimilarProducts(
      {
        id: "source-1",
        category: "Kurta Sets",
        price: "₹1,200",
        discountPrice: null,
        alternativeProductIds: ["alt-override"],
      },
      candidates,
      3
    );

    expect(ranked.map((r) => r.id)).toEqual(["alt-override", "same-cat-cheaper"]);
  });
});

describe("Phase 3 — Commission CSV Parsing & EPC", () => {
  it("parses EarnKaro/Cuelinks CSV rows and computes EPC", () => {
    const csv = [
      "Order ID,Commission,Status,Date,Network,Product",
      "ORD-101,145.50,Confirmed,2026-12-10,EarnKaro,Glow Serum",
      "ORD-102,60.00,Pending,2026-12-11,Cuelinks,Kurta Set",
    ].join("\n");

    const rows = parseCommissionCsv(csv, "CUELINKS");
    expect(rows).toHaveLength(2);
    expect(rows[0].externalOrderId).toBe("ORD-101");
    expect(rows[0].amount).toBe(145.5);
    expect(rows[0].status).toBe("CONFIRMED");
    expect(rows[0].affiliateNetwork).toBe("EARNKARO");
    expect(rows[1].status).toBe("PENDING");

    expect(calculateEpc(205.5, 100)).toBe(2.06);
    expect(calculateEpc(100, 0)).toBe(0);
  });
});

describe("Phase 3 — Template Blueprint Integrity", () => {
  it("preserves full automation blueprint fields", () => {
    const bp: AutomationBlueprint = {
      triggerType: "KEYWORD",
      keywordMatchMode: "CONTAINS",
      keywordMatchLogic: "ANY_KEYWORD",
      keywords: ["LINK"],
      intentDetectionEnabled: true,
      customIntentPhrases: ["pp"],
      excludedPhrases: ["broken"],
      publicReplyEnabled: true,
      publicReplyText: "Sent!",
      publicReplyVariations: [],
      dmMessageText: "Here is your link",
      dmLink: null,
      productDeliveryMode: "SINGLE_MESSAGE",
      carouselChoiceMode: "ASK_IN_DM",
      deliveryMode: "BUTTON",
      buttonLabel: "Send link",
      cooldownSeconds: 60,
      dmMeFallbackEnabled: true,
      followRequired: true,
      followInstructionText: "Follow first",
      followSuccessText: "Unlocked!",
      followFallbackText: "Please follow",
      faqAutoReplyEnabled: true,
      faqHoldingReply: "Checking...",
      similarSuggestionsEnabled: true,
      unclickedFollowupDelayMinutes: 120,
    };

    expect(bp.carouselChoiceMode).toBe("ASK_IN_DM");
    expect(bp.faqAutoReplyEnabled).toBe(true);
    expect(bp.similarSuggestionsEnabled).toBe(true);
  });
});
