import { prisma, type StockStatus } from "@replyza/database";
import { importProductFromUrl, ProductError } from "./product.service";

export function parseNumericPrice(priceStr: string | null | undefined): number | null {
  if (!priceStr) return null;
  const cleaned = priceStr.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

export function calculatePriceChangePct(
  oldPrice: string | null | undefined,
  newPrice: string | null | undefined
): number | null {
  const oldNum = parseNumericPrice(oldPrice);
  const newNum = parseNumericPrice(newPrice);
  if (oldNum === null || newNum === null || oldNum <= 0) return null;
  return Math.round((Math.abs(newNum - oldNum) / oldNum) * 1000) / 10;
}

export function normalizeStockStatus(availability: string | null | undefined): StockStatus {
  if (!availability) return "UNKNOWN";
  const lower = availability.toLowerCase();
  if (
    lower.includes("outofstock") ||
    lower.includes("out_of_stock") ||
    lower.includes("soldout") ||
    lower.includes("discontinued") ||
    lower.includes("unavailable")
  ) {
    return "OUT_OF_STOCK";
  }
  if (
    lower.includes("instock") ||
    lower.includes("in_stock") ||
    lower.includes("onlineonly") ||
    lower.includes("limitedavailability") ||
    lower.includes("available")
  ) {
    return "IN_STOCK";
  }
  return "UNKNOWN";
}

export async function syncProductPriceAndStock(productId: string, userId?: string) {
  const product = await prisma.affiliateProduct.findFirst({
    where: {
      id: productId,
      ...(userId ? { userId } : {}),
    },
    include: {
      automationProducts: {
        include: {
          automation: {
            select: { id: true, name: true, status: true },
          },
        },
      },
    },
  });

  if (!product) {
    throw new ProductError("Product not found", 404);
  }

  const targetUrl = product.originalUrl || product.affiliateUrl;
  const scraped = await importProductFromUrl(targetUrl);
  const now = new Date();

  const nextPrice = scraped.price || product.price;
  const nextStock: StockStatus =
    scraped.availability !== null
      ? normalizeStockStatus(scraped.availability)
      : product.stockStatus;

  const pctChange = calculatePriceChangePct(product.price, nextPrice);
  const threshold = product.priceChangeThresholdPct ?? 10;
  const priceChangedSignificantly =
    pctChange !== null && pctChange >= threshold && nextPrice !== product.price;
  const becameOutOfStock =
    nextStock === "OUT_OF_STOCK" && product.stockStatus !== "OUT_OF_STOCK";

  const updated = await prisma.affiliateProduct.update({
    where: { id: product.id },
    data: {
      price: nextPrice,
      previousPrice: priceChangedSignificantly ? product.price : product.previousPrice,
      stockStatus: nextStock,
      lastSyncedAt: now,
    },
  });

  const activeAutomations = product.automationProducts
    .map((ap) => ap.automation)
    .filter((a) => a.status === "ACTIVE" || a.status === "SCHEDULED");

  if (priceChangedSignificantly) {
    const targetAuto = activeAutomations[0] ?? null;
    await prisma.ownerAlert.create({
      data: {
        userId: product.userId,
        automationId: targetAuto?.id ?? null,
        type: "PRICE_CHANGED",
        title: `Price changed (${pctChange}%) — ${product.name}`,
        message: `Price moved from ${product.price ?? "unknown"} to ${nextPrice ?? "unknown"}.`,
      },
    });
  }

  if (becameOutOfStock) {
    const targetAuto = activeAutomations[0] ?? null;
    await prisma.ownerAlert.create({
      data: {
        userId: product.userId,
        automationId: targetAuto?.id ?? null,
        type: "OUT_OF_STOCK",
        title: `Out of stock — ${product.name}`,
        message: `"${product.name}" appears out of stock (behavior: ${product.outOfStockBehavior}).`,
      },
    });
  } else if (nextStock === "IN_STOCK") {
    await prisma.ownerAlert.updateMany({
      where: {
        userId: product.userId,
        type: "OUT_OF_STOCK",
        title: { contains: product.name },
        resolvedAt: null,
      },
      data: { resolvedAt: now, isRead: true },
    });
  }

  return updated;
}
