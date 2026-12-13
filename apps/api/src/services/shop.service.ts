import crypto from "node:crypto";
import { prisma } from "@replyza/database";
import { env } from "../config/env";

export class ShopError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
    this.name = "ShopError";
  }
}

export async function getShopSettings(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      shopSlug: true,
      shopTitle: true,
      shopBio: true,
      shopEnabled: true,
      shopHideOutOfStock: true,
    },
  });

  if (!user) throw new ShopError("User not found", 404);
  return user;
}

export async function updateShopSettings(
  userId: string,
  input: {
    shopSlug?: string | null;
    shopTitle?: string | null;
    shopBio?: string | null;
    shopEnabled?: boolean;
    shopHideOutOfStock?: boolean;
  }
) {
  const normalizedSlug =
    input.shopSlug !== undefined
      ? input.shopSlug
        ? input.shopSlug
            .toLowerCase()
            .replace(/[^a-z0-9-_]/g, "-")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "")
            .slice(0, 60)
        : null
      : undefined;

  if (normalizedSlug) {
    const existing = await prisma.user.findFirst({
      where: { shopSlug: normalizedSlug, id: { not: userId } },
      select: { id: true },
    });
    if (existing) {
      throw new ShopError("This shop URL slug is already taken", 409);
    }
  }

  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(normalizedSlug !== undefined ? { shopSlug: normalizedSlug } : {}),
      ...(input.shopTitle !== undefined ? { shopTitle: input.shopTitle } : {}),
      ...(input.shopBio !== undefined ? { shopBio: input.shopBio } : {}),
      ...(input.shopEnabled !== undefined ? { shopEnabled: input.shopEnabled } : {}),
      ...(input.shopHideOutOfStock !== undefined
        ? { shopHideOutOfStock: input.shopHideOutOfStock }
        : {}),
    },
    select: {
      shopSlug: true,
      shopTitle: true,
      shopBio: true,
      shopEnabled: true,
      shopHideOutOfStock: true,
    },
  });
}

export async function getPublicShopBySlug(slug: string) {
  const user = await prisma.user.findFirst({
    where: { shopSlug: slug.toLowerCase(), shopEnabled: true },
    select: {
      id: true,
      shopSlug: true,
      shopTitle: true,
      shopBio: true,
      shopHideOutOfStock: true,
    },
  });

  if (!user) {
    throw new ShopError("Shop not found or not published", 404);
  }

  const automations = await prisma.automation.findMany({
    where: {
      instagramAccount: { userId: user.id },
      status: { in: ["ACTIVE", "PAUSED", "EXPIRED"] },
    },
    include: {
      products: {
        orderBy: { sortOrder: "asc" },
        include: {
          affiliateProduct: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const publicApi = env.PUBLIC_API_URL.replace(/\/+$/, "");
  const seenProductIds = new Set<string>();
  const products: Array<{
    id: string;
    name: string;
    imageUrl: string | null;
    price: string | null;
    discountPrice: string | null;
    category: string;
    ctaLabel: string;
    stockStatus: string;
    shopUrl: string;
    automationId: string;
    automationName: string;
    postUrl: string | null;
  }> = [];

  for (const auto of automations) {
    for (const ap of auto.products) {
      const cat = ap.affiliateProduct;
      const productKey = cat?.id ?? ap.id;
      if (seenProductIds.has(productKey)) continue;

      const stockStatus = cat?.stockStatus ?? "UNKNOWN";
      if (user.shopHideOutOfStock && stockStatus === "OUT_OF_STOCK") {
        continue;
      }

      seenProductIds.add(productKey);

      let shopUrl = cat?.affiliateUrl ?? ap.affiliateUrl;
      const existingTracked = await prisma.trackedLink.findFirst({
        where: {
          automationId: auto.id,
          productId: cat?.id ?? null,
        },
        select: { shortCode: true },
      });

      if (existingTracked) {
        shopUrl = `${publicApi}/r/${existingTracked.shortCode}`;
      } else {
        const shortCode = crypto.randomBytes(5).toString("base64url");
        await prisma.trackedLink
          .create({
            data: {
              shortCode,
              automationId: auto.id,
              productId: cat?.id ?? null,
              destinationUrl: shopUrl,
            },
          })
          .then(() => {
            shopUrl = `${publicApi}/r/${shortCode}`;
          })
          .catch(() => {});
      }

      products.push({
        id: productKey,
        name: cat?.name ?? ap.name,
        imageUrl: cat?.imageUrl ?? ap.imageUrl,
        price: cat?.price ?? ap.price,
        discountPrice: cat?.discountPrice ?? ap.discountPrice,
        category: cat?.category || ap.category || "Featured",
        ctaLabel: cat?.ctaLabel ?? ap.ctaLabel ?? "Shop Now",
        stockStatus,
        shopUrl,
        automationId: auto.id,
        automationName: auto.name,
        postUrl: auto.boundMediaUrl ?? auto.mediaPermalink,
      });
    }
  }

  return {
    shop: {
      slug: user.shopSlug,
      title: user.shopTitle || "Creator Shop",
      bio: user.shopBio || "",
    },
    products,
  };
}
