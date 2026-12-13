import { prisma, type AffiliateNetwork, type CommissionStatus } from "@replyza/database";
import { parseAnalyticsRange } from "./analytics.service";
import { dispatchOutboundWebhookEvent } from "./webhook-outbound.service";

export interface ParsedCommissionRow {
  affiliateNetwork: AffiliateNetwork;
  externalOrderId: string | null;
  amount: number;
  currency: string;
  status: CommissionStatus;
  earnedAt: Date;
  productHint: string | null;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeStatus(raw: string | undefined): CommissionStatus {
  const s = (raw || "").trim().toLowerCase();
  if (s.includes("confirm") || s.includes("approv") || s.includes("paid") || s.includes("valid")) {
    return "CONFIRMED";
  }
  if (s.includes("cancel") || s.includes("reject") || s.includes("declin")) {
    return "CANCELLED";
  }
  return "PENDING";
}

function normalizeNetwork(
  raw: string | undefined,
  fallback: AffiliateNetwork
): AffiliateNetwork {
  const s = (raw || "").trim().toUpperCase();
  if (s.includes("EARNKARO")) return "EARNKARO";
  if (s.includes("MEESHO")) return "MEESHO";
  if (s.includes("CUELINKS")) return "CUELINKS";
  if (s.includes("OTHER")) return "OTHER";
  return fallback;
}

export function parseCommissionCsv(
  csvText: string,
  defaultNetwork: AffiliateNetwork = "CUELINKS"
): ParsedCommissionRow[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxOf = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h.includes(c)));

  const orderIdx = idxOf(["order", "transaction", "id"]);
  const amountIdx = idxOf(["commission", "earning", "amount", "payout"]);
  const statusIdx = idxOf(["status", "state"]);
  const dateIdx = idxOf(["date", "earned", "time", "created"]);
  const networkIdx = idxOf(["network", "partner", "source"]);
  const productIdx = idxOf(["product", "title", "url", "link", "subid"]);
  const currencyIdx = idxOf(["currency"]);

  const rows: ParsedCommissionRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const rawAmount = amountIdx >= 0 ? cols[amountIdx] : cols[1];
    const amountNum = Number.parseFloat(
      String(rawAmount || "0").replace(/[^0-9.-]/g, "")
    );
    if (!Number.isFinite(amountNum) || amountNum < 0) continue;

    const rawDate = dateIdx >= 0 ? cols[dateIdx] : undefined;
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const earnedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    rows.push({
      affiliateNetwork: normalizeNetwork(
        networkIdx >= 0 ? cols[networkIdx] : undefined,
        defaultNetwork
      ),
      externalOrderId: orderIdx >= 0 && cols[orderIdx] ? cols[orderIdx] : null,
      amount: Math.round(amountNum * 100) / 100,
      currency:
        currencyIdx >= 0 && cols[currencyIdx]
          ? cols[currencyIdx].toUpperCase().slice(0, 10)
          : "INR",
      status: normalizeStatus(statusIdx >= 0 ? cols[statusIdx] : undefined),
      earnedAt,
      productHint: productIdx >= 0 && cols[productIdx] ? cols[productIdx] : null,
    });
  }

  return rows;
}

export async function importCommissionsFromCsv(
  userId: string,
  input: {
    csvText?: string;
    rows?: Array<{
      affiliateNetwork?: AffiliateNetwork;
      externalOrderId?: string | null;
      amount: number;
      currency?: string;
      status?: CommissionStatus;
      earnedAt?: string;
      productHint?: string | null;
      productId?: string | null;
      automationId?: string | null;
    }>;
    defaultNetwork?: AffiliateNetwork;
  }
) {
  const defaultNetwork = input.defaultNetwork ?? "CUELINKS";
  const parsedRows: Array<
    ParsedCommissionRow & { productId?: string | null; automationId?: string | null }
  > = input.csvText
    ? parseCommissionCsv(input.csvText, defaultNetwork)
    : (input.rows ?? []).map((r) => ({
        affiliateNetwork: r.affiliateNetwork ?? defaultNetwork,
        externalOrderId: r.externalOrderId ?? null,
        amount: r.amount,
        currency: r.currency ?? "INR",
        status: r.status ?? "PENDING",
        earnedAt: r.earnedAt ? new Date(r.earnedAt) : new Date(),
        productHint: r.productHint ?? null,
        productId: r.productId ?? null,
        automationId: r.automationId ?? null,
      }));

  if (parsedRows.length === 0) {
    return { imported: 0, skipped: 0 };
  }

  const [products, automations] = await Promise.all([
    prisma.affiliateProduct.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        affiliateUrl: true,
        originalUrl: true,
        automationProducts: { select: { automationId: true }, take: 1 },
      },
    }),
    prisma.automation.findMany({
      where: { instagramAccount: { userId } },
      select: { id: true, name: true },
    }),
  ]);

  let imported = 0;
  let skipped = 0;

  for (const row of parsedRows) {
    let matchedProductId = row.productId ?? null;
    let matchedAutomationId = row.automationId ?? null;

    if (!matchedProductId && row.productHint) {
      const hint = row.productHint.toLowerCase();
      const matchedProduct = products.find(
        (p) =>
          p.affiliateUrl.toLowerCase().includes(hint) ||
          (p.originalUrl && p.originalUrl.toLowerCase().includes(hint)) ||
          p.name.toLowerCase().includes(hint) ||
          hint.includes(p.name.toLowerCase())
      );
      if (matchedProduct) {
        matchedProductId = matchedProduct.id;
        matchedAutomationId =
          matchedAutomationId ?? matchedProduct.automationProducts[0]?.automationId ?? null;
      }
    }

    if (!matchedAutomationId && row.productHint) {
      const hint = row.productHint.toLowerCase();
      const matchedAuto = automations.find(
        (a) => a.id === row.productHint || a.name.toLowerCase().includes(hint)
      );
      if (matchedAuto) matchedAutomationId = matchedAuto.id;
    }

    if (row.externalOrderId) {
      await prisma.commissionEntry.upsert({
        where: {
          userId_affiliateNetwork_externalOrderId: {
            userId,
            affiliateNetwork: row.affiliateNetwork,
            externalOrderId: row.externalOrderId,
          },
        },
        create: {
          userId,
          affiliateNetwork: row.affiliateNetwork,
          productId: matchedProductId,
          automationId: matchedAutomationId,
          externalOrderId: row.externalOrderId,
          amount: row.amount,
          currency: row.currency,
          status: row.status,
          earnedAt: row.earnedAt,
        },
        update: {
          amount: row.amount,
          status: row.status,
          productId: matchedProductId ?? undefined,
          automationId: matchedAutomationId ?? undefined,
        },
      });
      imported++;
    } else {
      await prisma.commissionEntry.create({
        data: {
          userId,
          affiliateNetwork: row.affiliateNetwork,
          productId: matchedProductId,
          automationId: matchedAutomationId,
          externalOrderId: null,
          amount: row.amount,
          currency: row.currency,
          status: row.status,
          earnedAt: row.earnedAt,
        },
      });
      imported++;
    }
  }

  return { imported, skipped };
}

export async function createManualCommission(
  userId: string,
  input: {
    affiliateNetwork: AffiliateNetwork;
    productId?: string | null;
    automationId?: string | null;
    externalOrderId?: string | null;
    amount: number;
    currency?: string;
    status?: CommissionStatus;
    earnedAt?: string;
  }
) {
  const entry = await prisma.commissionEntry.create({
    data: {
      userId,
      affiliateNetwork: input.affiliateNetwork,
      productId: input.productId ?? null,
      automationId: input.automationId ?? null,
      externalOrderId: input.externalOrderId ?? null,
      amount: input.amount,
      currency: input.currency ?? "INR",
      status: input.status ?? "CONFIRMED",
      earnedAt: input.earnedAt ? new Date(input.earnedAt) : new Date(),
    },
  });

  void dispatchOutboundWebhookEvent(userId, "commission.recorded", {
    commissionId: entry.id,
    affiliateNetwork: entry.affiliateNetwork,
    amount: entry.amount,
    currency: entry.currency,
    status: entry.status,
  }).catch(() => {});

  return entry;
}

export function calculateEpc(earnings: number, clicks: number): number {
  if (clicks <= 0) return 0;
  return Math.round((earnings / clicks) * 100) / 100;
}

export async function getCommissionAnalytics(userId: string, rangeRaw?: string) {
  const { range, since } = parseAnalyticsRange(rangeRaw);

  const [entries, clicks, products, automations] = await Promise.all([
    prisma.commissionEntry.findMany({
      where: { userId, earnedAt: { gte: since } },
      orderBy: { earnedAt: "asc" },
    }),
    prisma.linkClick.findMany({
      where: {
        trackedLink: { automation: { instagramAccount: { userId } } },
        clickedAt: { gte: since },
      },
      select: { productId: true, automationId: true },
    }),
    prisma.affiliateProduct.findMany({
      where: { userId },
      select: { id: true, name: true, affiliateNetwork: true },
    }),
    prisma.automation.findMany({
      where: { instagramAccount: { userId } },
      select: { id: true, name: true },
    }),
  ]);

  let confirmedEarnings = 0;
  let pendingEarnings = 0;
  const dailyMap = new Map<string, number>();
  const postEarningsMap = new Map<string, number>();
  const productEarningsMap = new Map<string, number>();

  for (const e of entries) {
    if (e.status === "CANCELLED") continue;
    if (e.status === "CONFIRMED") confirmedEarnings += e.amount;
    else pendingEarnings += e.amount;

    const dayKey = e.earnedAt.toISOString().slice(0, 10);
    dailyMap.set(dayKey, (dailyMap.get(dayKey) ?? 0) + e.amount);

    if (e.automationId) {
      postEarningsMap.set(
        e.automationId,
        (postEarningsMap.get(e.automationId) ?? 0) + e.amount
      );
    }
    if (e.productId) {
      productEarningsMap.set(
        e.productId,
        (productEarningsMap.get(e.productId) ?? 0) + e.amount
      );
    }
  }

  const productClicks = new Map<string, number>();
  const postClicks = new Map<string, number>();
  for (const c of clicks) {
    if (c.productId) {
      productClicks.set(c.productId, (productClicks.get(c.productId) ?? 0) + 1);
    }
    postClicks.set(c.automationId, (postClicks.get(c.automationId) ?? 0) + 1);
  }

  const totalEarnings = confirmedEarnings + pendingEarnings;
  const avgEpc = calculateEpc(totalEarnings, clicks.length);

  const topEarningPosts = automations
    .map((a) => {
      const earnings = Math.round((postEarningsMap.get(a.id) ?? 0) * 100) / 100;
      const clk = postClicks.get(a.id) ?? 0;
      return {
        automationId: a.id,
        name: a.name,
        earnings,
        clicks: clk,
        epc: calculateEpc(earnings, clk),
      };
    })
    .filter((p) => p.earnings > 0 || p.clicks > 0)
    .sort((a, b) => b.earnings - a.earnings || b.clicks - a.clicks)
    .slice(0, 10);

  const topEarningProducts = products
    .map((p) => {
      const earnings = Math.round((productEarningsMap.get(p.id) ?? 0) * 100) / 100;
      const clk = productClicks.get(p.id) ?? 0;
      return {
        productId: p.id,
        name: p.name,
        affiliateNetwork: p.affiliateNetwork,
        earnings,
        clicks: clk,
        epc: calculateEpc(earnings, clk),
      };
    })
    .filter((p) => p.earnings > 0 || p.clicks > 0)
    .sort((a, b) => b.earnings - a.earnings || b.clicks - a.clicks)
    .slice(0, 10);

  const highClickZeroCommissionProducts = topEarningProducts
    .filter((p) => p.clicks >= 5 && p.earnings === 0)
    .slice(0, 5);

  return {
    range,
    confirmedEarnings: Math.round(confirmedEarnings * 100) / 100,
    pendingEarnings: Math.round(pendingEarnings * 100) / 100,
    totalClicks: clicks.length,
    avgEpc,
    dailyEarnings: Array.from(dailyMap.entries()).map(([date, amount]) => ({
      date,
      amount: Math.round(amount * 100) / 100,
    })),
    topEarningPosts,
    topEarningProducts,
    highClickZeroCommissionProducts,
  };
}
