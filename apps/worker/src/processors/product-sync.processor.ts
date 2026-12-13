import dns from "node:dns/promises";
import net from "node:net";
import { prisma, type StockStatus } from "@replyza/database";
import { decryptToken } from "@replyza/shared";
import { workerEnv } from "../config/env";
import { sendDirectMessage } from "../services/instagram-graph.service";

export function shouldNotifyWatchers(
  prevStock: StockStatus,
  nextStock: StockStatus,
  oldPriceNum: number | null,
  newPriceNum: number | null,
  thresholdPct: number
): { notifyRestock: boolean; notifyPriceDrop: boolean } {
  const notifyRestock = prevStock === "OUT_OF_STOCK" && nextStock === "IN_STOCK";
  const notifyPriceDrop =
    oldPriceNum !== null &&
    newPriceNum !== null &&
    oldPriceNum > 0 &&
    newPriceNum < oldPriceNum &&
    ((oldPriceNum - newPriceNum) / oldPriceNum) * 100 >= thresholdPct;
  return { notifyRestock, notifyPriceDrop };
}

function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    const [a, b] = lower.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (net.isIPv6(lower)) {
    return lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80");
  }
  return true;
}

async function isSafeUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (net.isIP(host)) return !isPrivateIp(host);
    const records = await dns.lookup(host, { all: true }).catch(() => []);
    return !records.some((r) => isPrivateIp(r.address));
  } catch {
    return false;
  }
}

function parseNumericPrice(priceStr: string | null | undefined): number | null {
  if (!priceStr) return null;
  const cleaned = priceStr.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!cleaned) return null;
  const val = Number.parseFloat(cleaned[0]);
  return Number.isFinite(val) && val > 0 ? val : null;
}

function normalizeStock(availability: string | null | undefined): StockStatus {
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

function extractPriceAndAvailability(html: string): {
  price: string | null;
  availability: string | null;
} {
  let price: string | null = null;
  let availability: string | null = null;

  const scriptRegex = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const nodes = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed["@graph"])
          ? parsed["@graph"]
          : [parsed];
      for (const node of nodes) {
        if (!node || typeof node !== "object") continue;
        const offers = Array.isArray(node.offers) ? node.offers[0] : node.offers;
        if (offers && typeof offers === "object") {
          if (!price && offers.price !== undefined && offers.price !== null) {
            const curr = typeof offers.priceCurrency === "string" ? `${offers.priceCurrency} ` : "";
            price = `${curr}${offers.price}`.trim().slice(0, 40);
          }
          if (!availability && typeof offers.availability === "string") {
            availability = offers.availability.split("/").pop() ?? offers.availability;
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  if (!price) {
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([^"']+)["']/i);
    if (m?.[1]) price = m[1].trim().slice(0, 40);
  }
  if (!availability) {
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:product:availability|og:availability)["'][^>]+content=["']([^"']+)["']/i);
    if (m?.[1]) availability = m[1].trim().slice(0, 60);
  }

  return { price, availability };
}

export async function runProductSyncScan(): Promise<{
  synced: number;
  priceAlerts: number;
  stockAlerts: number;
}> {
  const products = await prisma.affiliateProduct.findMany({
    where: {
      status: "ACTIVE",
      automationProducts: {
        some: {
          automation: {
            status: { in: ["ACTIVE", "SCHEDULED"] },
          },
        },
      },
    },
    include: {
      automationProducts: {
        include: {
          automation: {
            select: { id: true, status: true },
          },
        },
      },
    },
  });

  let synced = 0;
  let priceAlerts = 0;
  let stockAlerts = 0;

  for (const product of products) {
    const targetUrl = product.originalUrl || product.affiliateUrl;
    if (!(await isSafeUrl(targetUrl))) continue;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(targetUrl, {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": "ReplyzaBot/1.0 (+https://replyza.in)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (!res.ok) continue;
      const html = (await res.text()).slice(0, 512_000);
      const { price: scrapedPrice, availability } = extractPriceAndAvailability(html);
      const now = new Date();

      const nextPrice = scrapedPrice || product.price;
      const nextStock: StockStatus =
        availability !== null ? normalizeStock(availability) : product.stockStatus;

      const oldNum = parseNumericPrice(product.price);
      const newNum = parseNumericPrice(nextPrice);
      const pctChange =
        oldNum !== null && newNum !== null && oldNum > 0
          ? Math.round((Math.abs(newNum - oldNum) / oldNum) * 1000) / 10
          : null;

      const priceChanged =
        pctChange !== null &&
        pctChange >= (product.priceChangeThresholdPct ?? 10) &&
        nextPrice !== product.price;
      const becameOutOfStock =
        nextStock === "OUT_OF_STOCK" && product.stockStatus !== "OUT_OF_STOCK";

      await prisma.affiliateProduct.update({
        where: { id: product.id },
        data: {
          price: nextPrice,
          previousPrice: priceChanged ? product.price : product.previousPrice,
          stockStatus: nextStock,
          lastSyncedAt: now,
        },
      });
      synced++;

      const activeAutoId =
        product.automationProducts.find(
          (ap) => ap.automation.status === "ACTIVE" || ap.automation.status === "SCHEDULED"
        )?.automation.id ?? null;

      if (priceChanged) {
        await prisma.ownerAlert.create({
          data: {
            userId: product.userId,
            automationId: activeAutoId,
            type: "PRICE_CHANGED",
            title: `Price changed (${pctChange}%) — ${product.name}`,
            message: `Price moved from ${product.price ?? "unknown"} to ${nextPrice ?? "unknown"}.`,
          },
        });
        priceAlerts++;
      }

      if (becameOutOfStock) {
        await prisma.ownerAlert.create({
          data: {
            userId: product.userId,
            automationId: activeAutoId,
            type: "OUT_OF_STOCK",
            title: `Out of stock — ${product.name}`,
            message: `"${product.name}" appears out of stock (behavior: ${product.outOfStockBehavior}).`,
          },
        });
        stockAlerts++;
      }

      // Feature 12: Notify active ProductWatchSubscription subscribers on restock or price drop
      const { notifyRestock, notifyPriceDrop } = shouldNotifyWatchers(
        product.stockStatus,
        nextStock,
        oldNum,
        newNum,
        product.priceChangeThresholdPct ?? 10
      );

      if (notifyRestock || notifyPriceDrop) {
        const watchTypes: Array<"RESTOCK" | "PRICE_DROP" | "BOTH"> = ["BOTH"];
        if (notifyRestock) watchTypes.push("RESTOCK");
        if (notifyPriceDrop) watchTypes.push("PRICE_DROP");

        const subscribers = await prisma.productWatchSubscription.findMany({
          where: {
            productId: product.id,
            status: "ACTIVE",
            watchType: { in: watchTypes },
          },
          include: {
            instagramAccount: {
              select: { instagramUserId: true, encryptedAccessToken: true },
            },
          },
        });

        for (const sub of subscribers) {
          if (!sub.instagramAccount) continue;
          try {
            const token = decryptToken(
              sub.instagramAccount.encryptedAccessToken,
              workerEnv.metaTokenEncryptionKey
            );
            const reason = notifyRestock ? "is back in stock" : `dropped in price to ${nextPrice}`;
            await sendDirectMessage(
              sub.instagramAccount.instagramUserId,
              sub.recipientIgId,
              `Good news! ${product.name} ${reason} 🎉\nShop here: ${product.affiliateUrl}`,
              token
            );
            await prisma.productWatchSubscription.update({
              where: { id: sub.id },
              data: { status: "NOTIFIED", notifiedAt: now },
            });
          } catch {
            // Keep ACTIVE for next sync retry if transient
          }
        }
      }
    } catch {
      // Skip transient scrape failures cleanly
    } finally {
      clearTimeout(timeout);
    }
  }

  return { synced, priceAlerts, stockAlerts };
}
