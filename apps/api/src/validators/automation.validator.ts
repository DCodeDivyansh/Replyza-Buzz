import { z } from "zod";
import { validateTemplateVariables } from "@replyza/shared";

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const httpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL")
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "URL must use http:// or https://" }
  );

const imageUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith("data:image/")) {
        return val.length <= 2_800_000;
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Image must be a valid http(s) URL or uploaded image under 2MB" }
  );

export const automationProductInputSchema = z.object({
  affiliateProductId: z.string().regex(uuidRegex, "Invalid affiliate product ID").nullable().optional(),
  name: z.string().trim().min(1, "Product name is required").max(160),
  imageUrl: imageUrlSchema.nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  productUrl: httpUrlSchema.nullable().optional(),
  affiliateUrl: httpUrlSchema,
  originalUrl: httpUrlSchema.nullable().optional(),
  price: z.string().trim().max(40).nullable().optional(),
  discountPrice: z.string().trim().max(40).nullable().optional(),
  category: z.string().trim().max(80).nullable().optional(),
  ctaLabel: z.string().trim().min(1).max(20).default("Shop Now"),
  customMessage: z.string().trim().max(500).nullable().optional(),
  couponCode: z.string().trim().max(60).nullable().optional(),
  brand: z.string().trim().max(100).nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export type AutomationProductInput = z.infer<typeof automationProductInputSchema>;

function checkVariables(
  ctx: z.RefinementCtx,
  fields: Array<{ path: string; value?: string | null }>
) {
  for (const field of fields) {
    if (!field.value) continue;
    const res = validateTemplateVariables(field.value);
    if (!res.valid) {
      ctx.addIssue({
        code: "custom",
        path: [field.path],
        message: `Unsupported variable(s): ${res.unsupportedVariables.map((v) => `{{${v}}}`).join(", ")}`,
      });
    }
  }
}

export const createAutomationSchema = z
  .object({
    platform: z.enum(["INSTAGRAM", "FACEBOOK"]).default("INSTAGRAM"),

    instagramAccountId: z
      .string()
      .regex(uuidRegex, "Invalid account ID UUID")
      .nullable()
      .optional(),

    facebookPageId: z
      .string()
      .regex(uuidRegex, "Invalid Facebook page ID UUID")
      .nullable()
      .optional(),

    facebookMediaType: z.enum(["POST", "REEL"]).nullable().optional(),

    name: z.string().trim().min(1).max(100),

    // Nullable for all-media, next-post, or scheduled automations
    targetMode: z
      .enum(["SPECIFIC_POST", "ALL_POSTS", "NEXT_POST", "SCHEDULED_TIME"])
      .optional(),

    mediaId: z.string().trim().min(1).max(255).nullable().optional(),

    mediaPermalink: z.string().url().nullable().optional(),

    mediaType: z
      .enum(["IMAGE", "VIDEO", "CAROUSEL_ALBUM", "REELS"])
      .nullable()
      .optional(),

    scheduledActivateAt: z.string().datetime().nullable().optional(),

    bindingWindowEndAt: z.string().datetime().nullable().optional(),

    bindingWindowMinutes: z.number().int().min(5).max(120).optional(),

    mediaTypeFilter: z.enum(["ANY", "REELS", "FEED"]).default("ANY"),

    captionKeywordFilter: z.string().trim().max(100).nullable().optional(),

    triggerType: z.enum(["ANY_COMMENT", "KEYWORD"]),

    triggerSurfaces: z
      .array(
        z.enum([
          "POST_REEL_COMMENT",
          "STORY_REPLY",
          "LIVE_COMMENT",
          "AD_COMMENT",
          "DIRECT_DM",
        ])
      )
      .min(1)
      .default(["POST_REEL_COMMENT"]),

    keywordMatchMode: z.enum(["CONTAINS", "EXACT", "ANY"]).default("CONTAINS"),

    keywordMatchLogic: z.enum(["ANY_KEYWORD", "ALL_KEYWORDS"]).default("ANY_KEYWORD"),

    keywords: z
      .array(z.string().trim().min(1).max(50))
      .max(20)
      .default([]),

    intentDetectionEnabled: z.boolean().default(true),

    customIntentPhrases: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .default([]),

    excludedPhrases: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .default([]),

    publicReplyEnabled: z.boolean().default(true),

    publicReplyText: z.string().trim().max(500).default("Check your DMs {{username}}! Sent it your way 🔥"),

    publicReplyVariations: z
      .array(z.string().trim().min(1).max(500))
      .max(10)
      .default([]),

    dmMessageText: z.string().trim().min(1).max(2000),

    dmLink: httpUrlSchema.nullable().optional(),

    productDeliveryMode: z
      .enum(["SINGLE_MESSAGE", "SEPARATE_MESSAGES", "GENERIC_CARDS", "SELECTION_PROMPT"])
      .default("SINGLE_MESSAGE"),

    carouselChoiceMode: z
      .enum(["SEND_ALL", "ASK_IN_DM", "COMMENT_NUMBER_OR_ASK"])
      .default("SEND_ALL"),

    productIntroText: z.string().trim().max(1000).nullable().optional(),

    productClosingText: z.string().trim().max(1000).nullable().optional(),

    products: z.array(automationProductInputSchema).max(10).default([]),

    deliveryMode: z.enum(["DIRECT", "BUTTON"]).default("DIRECT"),

    buttonLabel: z.string().trim().min(1).max(20).nullable().optional(),

    cooldownSeconds: z.number().int().min(0).max(86400).default(0),

    dmMeFallbackEnabled: z.boolean().default(false),

    followRequired: z.boolean().default(false),

    followInstructionText: z.string().trim().max(1000).nullable().optional(),

    followSuccessText: z.string().trim().max(1000).nullable().optional(),

    followFallbackText: z.string().trim().max(1000).nullable().optional(),

    followUpEnabled: z.boolean().default(false),

    followUpText: z.string().trim().max(1000).nullable().optional(),

    faqAutoReplyEnabled: z.boolean().default(false),

    faqHoldingReply: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .default("Thanks for asking! Checking this for you and will reply shortly."),

    similarSuggestionsEnabled: z.boolean().default(false),

    unclickedFollowupDelayMinutes: z.number().int().min(5).max(1440).default(120),

    spamFilterEnabled: z.boolean().default(true),

    hideSpamComments: z.boolean().default(false),

    abTestEnabled: z.boolean().default(false),

    variantBConfig: z
      .object({
        dmMessage: z.string().trim().max(2000).optional(),
        ctaLabel: z.string().trim().max(30).optional(),
        followGateMessage: z.string().trim().max(1000).optional(),
      })
      .nullable()
      .optional(),

    multilingualEnabled: z.boolean().default(false),

    localizedTemplates: z
      .object({
        en: z.string().trim().max(2000).optional(),
        hi: z.string().trim().max(2000).optional(),
        hinglish: z.string().trim().max(2000).optional(),
      })
      .nullable()
      .optional(),

    templateId: z.string().regex(uuidRegex, "Invalid template ID UUID").nullable().optional()
  })
  .superRefine((data, ctx) => {
    if (data.platform === "INSTAGRAM" && !data.instagramAccountId) {
      ctx.addIssue({
        code: "custom",
        path: ["instagramAccountId"],
        message: "instagramAccountId is required for Instagram automations",
      });
    }

    if (data.platform === "FACEBOOK" && !data.facebookPageId) {
      ctx.addIssue({
        code: "custom",
        path: ["facebookPageId"],
        message: "facebookPageId is required for Facebook automations",
      });
    }

    if (
      data.triggerType === "KEYWORD" &&
      data.keywordMatchMode !== "ANY" &&
      data.keywords.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["keywords"],
        message: "At least one keyword is required for keyword automation"
      });
    }

    if (data.triggerType === "ANY_COMMENT" && data.keywords.length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["keywords"],
        message: "Keywords are not allowed for ANY_COMMENT automation"
      });
    }

    if (data.publicReplyEnabled && !data.publicReplyText.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["publicReplyText"],
        message: "Public reply text is required when public replies are enabled"
      });
    }

    if (data.targetMode === "SCHEDULED_TIME" && !data.scheduledActivateAt) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduledActivateAt"],
        message: "scheduledActivateAt is required for scheduled automations",
      });
    }

    if (data.scheduledActivateAt && data.bindingWindowEndAt) {
      const startMs = new Date(data.scheduledActivateAt).getTime();
      const endMs = new Date(data.bindingWindowEndAt).getTime();
      if (endMs <= startMs || endMs - startMs > 2 * 60 * 60 * 1000) {
        ctx.addIssue({
          code: "custom",
          path: ["bindingWindowEndAt"],
          message: "bindingWindowEndAt must be after scheduledActivateAt and within 2 hours",
        });
      }
    }

    checkVariables(ctx, [
      { path: "publicReplyText", value: data.publicReplyText },
      { path: "dmMessageText", value: data.dmMessageText },
      { path: "productIntroText", value: data.productIntroText },
      { path: "productClosingText", value: data.productClosingText },
      { path: "followInstructionText", value: data.followInstructionText },
      { path: "followSuccessText", value: data.followSuccessText },
      { path: "followFallbackText", value: data.followFallbackText },
      { path: "followUpText", value: data.followUpText },
    ]);
  });

export const updateAutomationSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),

    targetMode: z
      .enum(["SPECIFIC_POST", "ALL_POSTS", "NEXT_POST", "SCHEDULED_TIME"])
      .optional(),

    mediaId: z.string().trim().min(1).max(255).nullable().optional(),

    scheduledActivateAt: z.string().datetime().nullable().optional(),

    bindingWindowEndAt: z.string().datetime().nullable().optional(),

    bindingWindowMinutes: z.number().int().min(5).max(120).optional(),

    mediaTypeFilter: z.enum(["ANY", "REELS", "FEED"]).optional(),

    captionKeywordFilter: z.string().trim().max(100).nullable().optional(),

    triggerType: z.enum(["ANY_COMMENT", "KEYWORD"]).optional(),

    triggerSurfaces: z
      .array(
        z.enum([
          "POST_REEL_COMMENT",
          "STORY_REPLY",
          "LIVE_COMMENT",
          "AD_COMMENT",
          "DIRECT_DM",
        ])
      )
      .min(1)
      .optional(),

    keywordMatchMode: z.enum(["CONTAINS", "EXACT", "ANY"]).optional(),

    keywordMatchLogic: z.enum(["ANY_KEYWORD", "ALL_KEYWORDS"]).optional(),

    keywords: z
      .array(z.string().trim().min(1).max(50))
      .max(20)
      .optional(),

    intentDetectionEnabled: z.boolean().optional(),

    customIntentPhrases: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .optional(),

    excludedPhrases: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .optional(),

    publicReplyEnabled: z.boolean().optional(),

    publicReplyText: z.string().trim().max(500).optional(),

    publicReplyVariations: z
      .array(z.string().trim().min(1).max(500))
      .max(10)
      .optional(),

    dmMessageText: z.string().trim().min(1).max(2000).optional(),

    dmLink: httpUrlSchema.nullable().optional(),

    productDeliveryMode: z
      .enum(["SINGLE_MESSAGE", "SEPARATE_MESSAGES", "GENERIC_CARDS", "SELECTION_PROMPT"])
      .optional(),

    carouselChoiceMode: z
      .enum(["SEND_ALL", "ASK_IN_DM", "COMMENT_NUMBER_OR_ASK"])
      .optional(),

    productIntroText: z.string().trim().max(1000).nullable().optional(),

    productClosingText: z.string().trim().max(1000).nullable().optional(),

    products: z.array(automationProductInputSchema).max(10).optional(),

    deliveryMode: z.enum(["DIRECT", "BUTTON"]).optional(),

    buttonLabel: z.string().trim().min(1).max(20).nullable().optional(),

    cooldownSeconds: z.number().int().min(0).max(86400).optional(),

    dmMeFallbackEnabled: z.boolean().optional(),

    followRequired: z.boolean().optional(),

    followInstructionText: z.string().trim().max(1000).nullable().optional(),

    followSuccessText: z.string().trim().max(1000).nullable().optional(),

    followFallbackText: z.string().trim().max(1000).nullable().optional(),

    followUpEnabled: z.boolean().optional(),

    followUpText: z.string().trim().max(1000).nullable().optional(),

    faqAutoReplyEnabled: z.boolean().optional(),

    faqHoldingReply: z.string().trim().min(1).max(500).optional(),

    similarSuggestionsEnabled: z.boolean().optional(),

    unclickedFollowupDelayMinutes: z.number().int().min(5).max(1440).optional(),

    spamFilterEnabled: z.boolean().optional(),

    hideSpamComments: z.boolean().optional(),

    abTestEnabled: z.boolean().optional(),

    variantBConfig: z
      .object({
        dmMessage: z.string().trim().max(2000).optional(),
        ctaLabel: z.string().trim().max(30).optional(),
        followGateMessage: z.string().trim().max(1000).optional(),
      })
      .nullable()
      .optional(),

    multilingualEnabled: z.boolean().optional(),

    localizedTemplates: z
      .object({
        en: z.string().trim().max(2000).optional(),
        hi: z.string().trim().max(2000).optional(),
        hinglish: z.string().trim().max(2000).optional(),
      })
      .nullable()
      .optional(),

    templateId: z.string().regex(uuidRegex, "Invalid template ID UUID").nullable().optional()
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.triggerType === "KEYWORD" &&
      data.keywordMatchMode !== "ANY" &&
      data.keywords?.length === 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["keywords"],
        message: "At least one keyword is required for keyword automation"
      });
    }

    if (data.triggerType === "ANY_COMMENT" && data.keywords?.length) {
      ctx.addIssue({
        code: "custom",
        path: ["keywords"],
        message: "Keywords are not allowed for ANY_COMMENT automation"
      });
    }

    checkVariables(ctx, [
      { path: "publicReplyText", value: data.publicReplyText },
      { path: "dmMessageText", value: data.dmMessageText },
      { path: "productIntroText", value: data.productIntroText },
      { path: "productClosingText", value: data.productClosingText },
      { path: "followInstructionText", value: data.followInstructionText },
      { path: "followSuccessText", value: data.followSuccessText },
      { path: "followFallbackText", value: data.followFallbackText },
      { path: "followUpText", value: data.followUpText },
    ]);
  });

export const automationStatusSchema = z.object({
  status: z.enum(["ACTIVE", "PAUSED", "SCHEDULED"])
});

export const rebindAutomationSchema = z.object({
  bindingWindowMinutes: z.number().int().min(5).max(120).optional(),
});

export const testDmSchema = z.object({
  recipientIgId: z.string().trim().min(1).max(100).optional(),
});

export const preflightDraftSchema = z.object({
  automationId: z.string().regex(uuidRegex, "Invalid automation ID UUID").optional(),
  platform: z.enum(["INSTAGRAM", "FACEBOOK"]).optional(),
  instagramAccountId: z.string().regex(uuidRegex, "Invalid Instagram account ID UUID").optional(),
  facebookPageId: z.string().regex(uuidRegex, "Invalid Facebook page ID UUID").optional(),
  followRequired: z.boolean().optional(),
  targetMode: z.enum(["SPECIFIC_POST", "ALL_POSTS", "NEXT_POST", "SCHEDULED_TIME"]).optional(),
  mediaId: z.string().trim().nullable().optional(),
  triggerType: z.enum(["KEYWORD", "ANY_COMMENT"]).optional(),
  cooldownSeconds: z.number().int().min(0).max(86400).optional(),
  dmLink: z.string().trim().nullable().optional(),
  productDeliveryMode: z
    .enum(["SINGLE_MESSAGE", "SEPARATE_MESSAGES", "GENERIC_CARDS", "SELECTION_PROMPT"])
    .optional(),
  products: z
    .array(
      z.object({
        affiliateProductId: z.string().regex(uuidRegex).nullable().optional(),
        name: z.string().trim().optional(),
        imageUrl: z.string().trim().nullable().optional(),
        affiliateUrl: z.string().trim().optional(),
      })
    )
    .optional(),
});

export type PreflightDraftInput = z.infer<typeof preflightDraftSchema>;

export type CreateAutomationInput = z.infer<
  typeof createAutomationSchema
>;

export type UpdateAutomationInput = z.infer<
  typeof updateAutomationSchema
>;
