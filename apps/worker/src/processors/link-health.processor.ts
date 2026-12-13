import dns from "node:dns/promises";
import net from "node:net";
import { prisma, type AffiliateNetwork, type LinkStatus } from "@replyza/database";

const CUELINKS_HOSTS = ["linksredirect.com", "clnk.in", "cuelinks.com"];
const EARNKARO_HOSTS = ["earnkaro.com", "ekaro.in", "topdeals.app", "bitli.in"];
const OTHER_AFFILIATE_HOSTS = [
  "amzn.to",
  "fkrt.it",
  "fkrt.cc",
  "myntr.it",
  "ajiio.in",
  "wishlink.com",
  "hypd.store",
  "bit.ly",
  "tinyurl.com",
  "cutt.ly",
  "msho.in",
];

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

async function isSafeExternalUrl(rawUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (net.isIP(host)) return !isPrivateIp(host);
    const records = await dns.lookup(host, { all: true }).catch(() => []);
    if (records.some((r) => isPrivateIp(r.address))) return false;
    return true;
  } catch {
    return false;
  }
}

function detectAffiliateNetwork(urls: string[]): {
  isAffiliateLink: boolean;
  affiliateNetwork: AffiliateNetwork;
} {
  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      continue;
    }

    const host = parsed.hostname.toLowerCase();
    const search = parsed.searchParams;

    if (CUELINKS_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { isAffiliateLink: true, affiliateNetwork: "CUELINKS" };
    }
    if (EARNKARO_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { isAffiliateLink: true, affiliateNetwork: "EARNKARO" };
    }
    if (
      host === "msho.in" ||
      ((host === "meesho.com" || host.endsWith(".meesho.com")) &&
        (search.has("aff_id") ||
          search.get("utm_source")?.toLowerCase().includes("creator") ||
          parsed.pathname.toLowerCase().includes("/creator")))
    ) {
      return { isAffiliateLink: true, affiliateNetwork: "MEESHO" };
    }
    if (OTHER_AFFILIATE_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { isAffiliateLink: true, affiliateNetwork: "OTHER" };
    }
    if (
      (host.includes("amazon.") && search.has("tag")) ||
      (host.includes("flipkart.") && search.has("affid")) ||
      search.has("aff_id") ||
      search.has("pub_id") ||
      search.has("subid")
    ) {
      return { isAffiliateLink: true, affiliateNetwork: "OTHER" };
    }
  }
  return { isAffiliateLink: false, affiliateNetwork: "NONE" };
}

async function checkSingleProductUrl(rawUrl: string): Promise<{
  linkStatus: LinkStatus;
  isAffiliateLink: boolean;
  affiliateNetwork: AffiliateNetwork;
  lastCheckError: string | null;
}> {
  if (!(await isSafeExternalUrl(rawUrl))) {
    return {
      linkStatus: "BROKEN",
      isAffiliateLink: false,
      affiliateNetwork: "NONE",
      lastCheckError: "Invalid or restricted URL",
    };
  }

  const visited: string[] = [rawUrl];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  let currentUrl = rawUrl;
  let lastStatus: number | null = null;

  try {
    for (let hop = 0; hop < 5; hop++) {
      let res = await fetch(currentUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": "ReplyzaLinkChecker/1.0 (+https://replyza.in)" },
      });

      if (res.status === 405 || res.status === 501) {
        res = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: { "User-Agent": "ReplyzaLinkChecker/1.0 (+https://replyza.in)" },
        });
        await res.body?.cancel().catch(() => {});
      }

      lastStatus = res.status;
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl).toString();
        if (!(await isSafeExternalUrl(nextUrl))) {
          return {
            linkStatus: "BROKEN",
            isAffiliateLink: false,
            affiliateNetwork: "NONE",
            lastCheckError: "Redirect targets restricted address",
          };
        }
        visited.push(nextUrl);
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    const netInfo = detectAffiliateNetwork(visited);
    if (lastStatus === null || lastStatus >= 400) {
      return {
        linkStatus: "BROKEN",
        isAffiliateLink: netInfo.isAffiliateLink,
        affiliateNetwork: netInfo.affiliateNetwork,
        lastCheckError: `HTTP ${lastStatus ?? "error"}`,
      };
    }

    return {
      linkStatus: netInfo.isAffiliateLink ? "HEALTHY" : "DIRECT_NO_COMMISSION",
      isAffiliateLink: netInfo.isAffiliateLink,
      affiliateNetwork: netInfo.affiliateNetwork,
      lastCheckError: null,
    };
  } catch (err) {
    const netInfo = detectAffiliateNetwork(visited);
    return {
      linkStatus: "BROKEN",
      isAffiliateLink: netInfo.isAffiliateLink,
      affiliateNetwork: netInfo.affiliateNetwork,
      lastCheckError: err instanceof Error ? err.message : "Link check failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runLinkHealthScan(): Promise<{
  checked: number;
  healthy: number;
  direct: number;
  broken: number;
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
            select: {
              id: true,
              name: true,
              status: true,
            },
          },
        },
      },
    },
  });

  let healthy = 0;
  let direct = 0;
  let broken = 0;

  for (const product of products) {
    const result = await checkSingleProductUrl(product.affiliateUrl);
    const now = new Date();

    await prisma.affiliateProduct.update({
      where: { id: product.id },
      data: {
        linkStatus: result.linkStatus,
        isAffiliateLink: result.isAffiliateLink,
        affiliateNetwork: result.affiliateNetwork,
        lastCheckedAt: now,
        lastCheckError: result.lastCheckError,
      },
    });

    if (result.linkStatus === "HEALTHY") healthy++;
    else if (result.linkStatus === "DIRECT_NO_COMMISSION") direct++;
    else broken++;

    const activeAutomations = product.automationProducts
      .map((ap) => ap.automation)
      .filter((a) => a.status === "ACTIVE" || a.status === "SCHEDULED");

    if (result.linkStatus === "BROKEN") {
      for (const auto of activeAutomations) {
        const existing = await prisma.ownerAlert.findFirst({
          where: {
            userId: product.userId,
            automationId: auto.id,
            type: "LINK_BROKEN",
            resolvedAt: null,
          },
          select: { id: true },
        });
        if (!existing) {
          await prisma.ownerAlert.create({
            data: {
              userId: product.userId,
              automationId: auto.id,
              type: "LINK_BROKEN",
              title: `Link broken — ${auto.name}`,
              message: `Product "${product.name}" failed link health check (${result.lastCheckError ?? "unreachable"}).`,
            },
          });
        }
      }
    } else if (activeAutomations.length > 0) {
      await prisma.ownerAlert.updateMany({
        where: {
          userId: product.userId,
          automationId: { in: activeAutomations.map((a) => a.id) },
          type: "LINK_BROKEN",
          resolvedAt: null,
        },
        data: {
          resolvedAt: now,
          isRead: true,
        },
      });
    }
  }

  return { checked: products.length, healthy, direct, broken };
}
