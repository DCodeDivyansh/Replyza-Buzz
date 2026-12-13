import { prisma } from "@replyza/database";

export interface SimilarProductCandidate {
  id: string;
  name: string;
  imageUrl: string | null;
  description: string | null;
  affiliateUrl: string;
  price: string | null;
  discountPrice: string | null;
  category: string | null;
  ctaLabel: string;
  couponCode: string | null;
  brand: string | null;
  stockStatus: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
  linkStatus: "HEALTHY" | "BROKEN" | "DIRECT_NO_COMMISSION" | "UNCHECKED";
}

function parsePriceNum(priceStr: string | null | undefined): number | null {
  if (!priceStr) return null;
  const cleaned = priceStr.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

/**
 * Pure ranking helper: prioritizes owner-approved alternativeProductIds first,
 * then same-category products at equal or lower price, excluding out-of-stock or broken links.
 */
export function rankSimilarProducts(
  source: {
    id: string;
    category: string | null;
    price: string | null;
    discountPrice: string | null;
    alternativeProductIds: string[];
  },
  candidates: SimilarProductCandidate[],
  limit = 3
): SimilarProductCandidate[] {
  const eligible = candidates.filter(
    (c) =>
      c.id !== source.id &&
      c.stockStatus !== "OUT_OF_STOCK" &&
      c.linkStatus !== "BROKEN"
  );

  const overrideSet = new Set(source.alternativeProductIds);
  const overrides: SimilarProductCandidate[] = [];
  for (const altId of source.alternativeProductIds) {
    const found = eligible.find((c) => c.id === altId);
    if (found) overrides.push(found);
  }

  const sourcePrice = parsePriceNum(source.discountPrice || source.price);
  const fallbacks = eligible
    .filter((c) => !overrideSet.has(c.id))
    .filter((c) => {
      if (source.category && c.category) {
        return c.category.toLowerCase() === source.category.toLowerCase();
      }
      return true;
    })
    .filter((c) => {
      if (sourcePrice === null) return true;
      const cPrice = parsePriceNum(c.discountPrice || c.price);
      return cPrice === null || cPrice <= sourcePrice;
    })
    .sort((a, b) => {
      const pa = parsePriceNum(a.discountPrice || a.price) ?? Number.MAX_SAFE_INTEGER;
      const pb = parsePriceNum(b.discountPrice || b.price) ?? Number.MAX_SAFE_INTEGER;
      return pa - pb;
    });

  return [...overrides, ...fallbacks].slice(0, limit);
}

export async function getSimilarProducts(
  productId: string,
  limit = 3
): Promise<SimilarProductCandidate[]> {
  const source = await prisma.affiliateProduct.findUnique({
    where: { id: productId },
    select: {
      id: true,
      userId: true,
      category: true,
      price: true,
      discountPrice: true,
      alternativeProductIds: true,
    },
  });

  if (!source) return [];

  const candidates = await prisma.affiliateProduct.findMany({
    where: {
      userId: source.userId,
      status: "ACTIVE",
      id: { not: source.id },
      stockStatus: { not: "OUT_OF_STOCK" },
      linkStatus: { not: "BROKEN" },
    },
    select: {
      id: true,
      name: true,
      imageUrl: true,
      description: true,
      affiliateUrl: true,
      price: true,
      discountPrice: true,
      category: true,
      ctaLabel: true,
      couponCode: true,
      brand: true,
      stockStatus: true,
      linkStatus: true,
    },
    take: 50,
  });

  return rankSimilarProducts(source, candidates, limit);
}
