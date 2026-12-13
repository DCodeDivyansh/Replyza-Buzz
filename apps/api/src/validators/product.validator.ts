import { z } from "zod";

const httpUrlSchema = z
  .string()
  .trim()
  .url("Must be a valid URL (including https://)")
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
        // Cap inline data URLs at ~2MB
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

export const createProductSchema = z.object({
  name: z.string().trim().min(1, "Product name is required").max(160),
  brand: z.string().trim().max(100).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  imageUrl: imageUrlSchema.nullable().optional(),
  affiliateUrl: httpUrlSchema,
  originalUrl: httpUrlSchema.nullable().optional(),
  price: z.string().trim().max(40).nullable().optional(),
  discountPrice: z.string().trim().max(40).nullable().optional(),
  discountInfo: z.string().trim().max(120).nullable().optional(),
  couponCode: z.string().trim().max(60).nullable().optional(),
  affiliatePartner: z.string().trim().max(100).nullable().optional(),
  category: z.string().trim().max(80).nullable().optional(),
  ctaLabel: z.string().trim().min(1).max(30).default("Shop Now"),
  notes: z.string().trim().max(1000).nullable().optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).default("ACTIVE"),
  outOfStockBehavior: z
    .enum(["PAUSE", "SHOW_UNAVAILABLE", "SWAP_ALTERNATIVE"])
    .default("SHOW_UNAVAILABLE"),
  priceChangeThresholdPct: z.number().int().min(1).max(100).default(10),
  faqData: z
    .object({
      codAvailable: z.boolean().nullable().optional(),
      deliveryDays: z.string().trim().max(120).nullable().optional(),
      returnPolicy: z.string().trim().max(240).nullable().optional(),
      sizesAvailable: z.string().trim().max(120).nullable().optional(),
      customFaqs: z
        .array(
          z.object({
            question: z.string().trim().min(1).max(200),
            answer: z.string().trim().min(1).max(500),
          })
        )
        .max(15)
        .optional(),
    })
    .nullable()
    .optional(),
  styleTags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  alternativeProductIds: z.array(z.string().uuid()).max(5).default([]),
  notifyMeEnabled: z.boolean().default(false),
});

export const updateProductSchema = createProductSchema.partial().strict();

export const importMetadataSchema = z.object({
  url: httpUrlSchema,
});

export const importUrlSchema = importMetadataSchema;

export const swapProductLinkSchema = z.object({
  affiliateUrl: httpUrlSchema,
});

export const bulkImportOrderedSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().max(160).optional(),
        url: z.string().trim().optional(),
        affiliateUrl: z.string().trim().optional(),
        originalUrl: z.string().trim().nullable().optional(),
        imageUrl: z.string().trim().nullable().optional(),
        description: z.string().trim().max(1000).nullable().optional(),
        price: z.string().trim().max(40).nullable().optional(),
        discountPrice: z.string().trim().max(40).nullable().optional(),
        brand: z.string().trim().max(100).nullable().optional(),
        category: z.string().trim().max(80).nullable().optional(),
        ctaLabel: z.string().trim().max(30).optional(),
      })
    )
    .min(1, "At least one product row is required")
    .max(100),
});

export const bulkImportProductsSchema = z.object({
  rawText: z.string().trim().min(1).max(20000).optional(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(160),
        affiliateUrl: httpUrlSchema,
        originalUrl: httpUrlSchema.nullable().optional(),
        imageUrl: imageUrlSchema.nullable().optional(),
        description: z.string().trim().max(1000).nullable().optional(),
        price: z.string().trim().max(40).nullable().optional(),
        discountPrice: z.string().trim().max(40).nullable().optional(),
        brand: z.string().trim().max(100).nullable().optional(),
        category: z.string().trim().max(80).nullable().optional(),
        ctaLabel: z.string().trim().min(1).max(30).optional(),
      })
    )
    .max(50)
    .optional(),
  extractMetadata: z.boolean().default(false),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type BulkImportProductsInput = z.infer<typeof bulkImportProductsSchema>;
