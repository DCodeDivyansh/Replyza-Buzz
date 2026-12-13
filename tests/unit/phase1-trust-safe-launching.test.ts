import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectAffiliateNetwork,
  verifyProductLink,
} from "../../apps/api/src/services/link-health.service";
import { importProductFromUrl } from "../../apps/api/src/services/product.service";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("Phase 1 — Affiliate Link Detection & Verification", () => {
  it("detects Cuelinks, EarnKaro, Meesho Creator, Amazon tag, and direct links", () => {
    expect(detectAffiliateNetwork(["https://linksredirect.com/?pub_id=123&url=https%3A%2F%2Famazon.in"])).toEqual({
      isAffiliateLink: true,
      affiliateNetwork: "CUELINKS",
    });
    expect(detectAffiliateNetwork(["https://ekaro.in/enkr2026"])).toEqual({
      isAffiliateLink: true,
      affiliateNetwork: "EARNKARO",
    });
    expect(detectAffiliateNetwork(["https://msho.in/abc"])).toEqual({
      isAffiliateLink: true,
      affiliateNetwork: "MEESHO",
    });
    expect(detectAffiliateNetwork(["https://www.amazon.in/dp/B001?tag=creator-21"])).toEqual({
      isAffiliateLink: true,
      affiliateNetwork: "OTHER",
    });
    expect(detectAffiliateNetwork(["https://www.amazon.in/dp/B001"])).toEqual({
      isAffiliateLink: false,
      affiliateNetwork: "NONE",
    });
  });

  it("follows redirects and marks affiliate links HEALTHY", async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://www.amazon.in/dp/B001" },
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    const result = await verifyProductLink(
      "https://linksredirect.com/?pub_id=99&url=https%3A%2F%2Fwww.amazon.in%2Fdp%2FB001"
    );

    expect(result.linkStatus).toBe("HEALTHY");
    expect(result.isAffiliateLink).toBe(true);
    expect(result.affiliateNetwork).toBe("CUELINKS");
    expect(result.finalUrl).toBe("https://www.amazon.in/dp/B001");
  });

  it("marks reachable non-affiliate links as DIRECT_NO_COMMISSION", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    const result = await verifyProductLink("https://www.flipkart.com/item/p/123");
    expect(result.linkStatus).toBe("DIRECT_NO_COMMISSION");
    expect(result.isAffiliateLink).toBe(false);
    expect(result.affiliateNetwork).toBe("NONE");
  });

  it("marks 404 and private/local URLs as BROKEN", async () => {
    global.fetch = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    const notFound = await verifyProductLink("https://example.com/missing-product");
    expect(notFound.linkStatus).toBe("BROKEN");
    expect(notFound.lastCheckError).toContain("404");

    const ssrf = await verifyProductLink("http://127.0.0.1:4000/secret");
    expect(ssrf.linkStatus).toBe("BROKEN");
  });
});

describe("Phase 1 — Product Import from URL (JSON-LD & OpenGraph)", () => {
  it("extracts title, image, price, rating, availability, and brand", async () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Fallback Title" />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org/",
              "@type": "Product",
              "name": "Vitamin C Glow Serum",
              "image": "https://cdn.example.com/serum.jpg",
              "description": "Brightening daily serum",
              "brand": { "@type": "Brand", "name": "Minimalist" },
              "aggregateRating": { "@type": "AggregateRating", "ratingValue": "4.7" },
              "offers": {
                "@type": "Offer",
                "priceCurrency": "INR",
                "price": "599",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body></body>
      </html>
    `;

    global.fetch = vi.fn().mockResolvedValue(
      new Response(html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      })
    );

    const imported = await importProductFromUrl("https://example.com/serum");
    expect(imported.extracted).toBe(true);
    expect(imported.title).toBe("Vitamin C Glow Serum");
    expect(imported.imageUrl).toBe("https://cdn.example.com/serum.jpg");
    expect(imported.price).toBe("INR 599");
    expect(imported.rating).toBe("4.7");
    expect(imported.availability).toBe("InStock");
    expect(imported.brand).toBe("Minimalist");
    expect(imported.warnings).toEqual([]);
  });
});
