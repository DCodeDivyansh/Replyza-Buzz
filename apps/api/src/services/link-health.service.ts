import { prisma, type AffiliateNetwork, type LinkStatus } from "@replyza/database";
import { assertSafeExternalUrl, ProductError } from "./product.service";

export interface LinkVerificationResult {
  linkStatus: LinkStatus;
  isAffiliateLink: boolean;
  affiliateNetwork: AffiliateNetwork;
  finalUrl: string;
  httpStatus: number | null;
  lastCheckedAt: Date;
  lastCheckError: string | null;
}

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

/**
 * Inspect a URL (and any redirect hops) to determine whether it is a monetized
 * affiliate link and which affiliate network it belongs to.
 */
export function detectAffiliateNetwork(urls: string[]): {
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
      (host === "meesho.com" || host.endsWith(".meesho.com")) &&
      (search.has("aff_id") ||
        search.get("utm_source")?.toLowerCase().includes("creator") ||
        parsed.pathname.toLowerCase().includes("/creator"))
    ) {
      return { isAffiliateLink: true, affiliateNetwork: "MEESHO" };
    }

    if (host === "msho.in") {
      return { isAffiliateLink: true, affiliateNetwork: "MEESHO" };
    }

    if (OTHER_AFFILIATE_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { isAffiliateLink: true, affiliateNetwork: "OTHER" };
    }

    // Amazon Associates tag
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

/**
 * Follow redirects (with SSRF checks at every hop) and check HTTP status + affiliate signals.
 */
export async function verifyProductLink(rawUrl: string): Promise<LinkVerificationResult> {
  const now = new Date();
  const visitedUrls: string[] = [rawUrl];

  try {
    await assertSafeExternalUrl(rawUrl);
  } catch (err) {
    return {
      linkStatus: "BROKEN",
      isAffiliateLink: false,
      affiliateNetwork: "NONE",
      finalUrl: rawUrl,
      httpStatus: null,
      lastCheckedAt: now,
      lastCheckError: err instanceof Error ? err.message : "Invalid or unsafe URL",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  let currentUrl = rawUrl;
  let lastStatus: number | null = null;
  const requestHeaders = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  };

  try {
    for (let hop = 0; hop < 5; hop++) {
      let res = await fetch(currentUrl, {
        method: "HEAD",
        redirect: "manual",
        signal: controller.signal,
        headers: requestHeaders,
      });

      // Some e-commerce servers reject HEAD with 403, 405, or 501; retry with GET.
      if (res.status === 403 || res.status === 405 || res.status === 501) {
        await res.body?.cancel().catch(() => {});
        res = await fetch(currentUrl, {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: requestHeaders,
        });
        await res.body?.cancel().catch(() => {});
      }

      lastStatus = res.status;

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        if (!location) break;
        const nextUrl = new URL(location, currentUrl).toString();
        await assertSafeExternalUrl(nextUrl);
        visitedUrls.push(nextUrl);
        currentUrl = nextUrl;
        continue;
      }

      break;
    }

    const networkInfo = detectAffiliateNetwork(visitedUrls);

    if (lastStatus === 403) {
      return {
        linkStatus: networkInfo.isAffiliateLink ? "HEALTHY" : "DIRECT_NO_COMMISSION",
        isAffiliateLink: networkInfo.isAffiliateLink,
        affiliateNetwork: networkInfo.affiliateNetwork,
        finalUrl: currentUrl,
        httpStatus: 403,
        lastCheckedAt: now,
        lastCheckError: "Site blocked automated check — HTTP 403",
      };
    }

    if (lastStatus === null || lastStatus >= 400) {
      return {
        linkStatus: "BROKEN",
        isAffiliateLink: networkInfo.isAffiliateLink,
        affiliateNetwork: networkInfo.affiliateNetwork,
        finalUrl: currentUrl,
        httpStatus: lastStatus,
        lastCheckedAt: now,
        lastCheckError: `HTTP ${lastStatus ?? "error"}`,
      };
    }

    return {
      linkStatus: networkInfo.isAffiliateLink ? "HEALTHY" : "DIRECT_NO_COMMISSION",
      isAffiliateLink: networkInfo.isAffiliateLink,
      affiliateNetwork: networkInfo.affiliateNetwork,
      finalUrl: currentUrl,
      httpStatus: lastStatus,
      lastCheckedAt: now,
      lastCheckError: null,
    };
  } catch (err) {
    const networkInfo = detectAffiliateNetwork(visitedUrls);
    return {
      linkStatus: "BROKEN",
      isAffiliateLink: networkInfo.isAffiliateLink,
      affiliateNetwork: networkInfo.affiliateNetwork,
      finalUrl: currentUrl,
      httpStatus: lastStatus,
      lastCheckedAt: now,
      lastCheckError:
        err instanceof Error
          ? err.name === "AbortError"
            ? "Request timed out"
            : err.message
          : "Link check failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function verifyAndPersistProductLink(productId: string, userId: string) {
  const product = await prisma.affiliateProduct.findFirst({
    where: { id: productId, userId },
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

  if (!product) {
    throw new ProductError("Product not found", 404);
  }

  const result = await verifyProductLink(product.affiliateUrl);

  const updated = await prisma.affiliateProduct.update({
    where: { id: product.id },
    data: {
      linkStatus: result.linkStatus,
      isAffiliateLink: result.isAffiliateLink,
      affiliateNetwork: result.affiliateNetwork,
      lastCheckedAt: result.lastCheckedAt,
      lastCheckError: result.lastCheckError,
    },
  });

  if (result.linkStatus === "BROKEN") {
    const activeAutomations = product.automationProducts
      .map((ap) => ap.automation)
      .filter((a) => a.status === "ACTIVE" || a.status === "SCHEDULED");

    for (const auto of activeAutomations) {
      const existingAlert = await prisma.ownerAlert.findFirst({
        where: {
          userId,
          automationId: auto.id,
          type: "LINK_BROKEN",
          resolvedAt: null,
        },
        select: { id: true },
      });

      if (!existingAlert) {
        await prisma.ownerAlert.create({
          data: {
            userId,
            automationId: auto.id,
            type: "LINK_BROKEN",
            title: `Link broken — ${auto.name}`,
            message: `Product "${product.name}" failed link verification (${result.lastCheckError ?? "unreachable"}).`,
          },
        });
      }
    }
  } else {
    const automationIds = product.automationProducts.map((ap) => ap.automation.id);
    if (automationIds.length > 0) {
      await prisma.ownerAlert.updateMany({
        where: {
          userId,
          automationId: { in: automationIds },
          type: "LINK_BROKEN",
          resolvedAt: null,
        },
        data: {
          resolvedAt: new Date(),
          isRead: true,
        },
      });
    }
  }

  return updated;
}

export async function swapProductLink(
  userId: string,
  productId: string,
  newUrl: string
) {
  await assertSafeExternalUrl(newUrl);

  const existing = await prisma.affiliateProduct.findFirst({
    where: { id: productId, userId },
    select: { id: true, affiliateUrl: true },
  });

  if (!existing) {
    throw new ProductError("Product not found", 404);
  }

  await prisma.$transaction(async (tx) => {
    await tx.affiliateProduct.update({
      where: { id: productId },
      data: {
        affiliateUrl: newUrl,
        linkStatus: "UNCHECKED",
        lastCheckError: null,
      },
    });

    await tx.automationProduct.updateMany({
      where: { affiliateProductId: productId },
      data: { affiliateUrl: newUrl },
    });

    await tx.automation.updateMany({
      where: {
        instagramAccount: { userId },
        dmLink: existing.affiliateUrl,
        products: {
          some: { affiliateProductId: productId },
        },
      },
      data: { dmLink: newUrl },
    });
  });

  return verifyAndPersistProductLink(productId, userId);
}

export async function getLinkHealthAlerts(userId: string) {
  const brokenProducts = await prisma.affiliateProduct.findMany({
    where: {
      userId,
      status: "ACTIVE",
      linkStatus: "BROKEN",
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
    orderBy: { updatedAt: "desc" },
  });

  const directProductsCount = await prisma.affiliateProduct.count({
    where: {
      userId,
      status: "ACTIVE",
      linkStatus: "DIRECT_NO_COMMISSION",
    },
  });

  const ownerAlerts = await prisma.ownerAlert.findMany({
    where: {
      userId,
      resolvedAt: null,
    },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return {
    brokenProducts: brokenProducts.map((p) => ({
      id: p.id,
      name: p.name,
      affiliateUrl: p.affiliateUrl,
      linkStatus: p.linkStatus,
      lastCheckError: p.lastCheckError,
      lastCheckedAt: p.lastCheckedAt,
      automations: p.automationProducts.map((ap) => ap.automation),
    })),
    directProductsCount,
    ownerAlerts,
  };
}
