"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ExternalLink, Package, Search, ShoppingBag } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";

interface ShopProduct {
  id: string;
  name: string;
  imageUrl: string | null;
  price: string | null;
  discountPrice: string | null;
  category: string;
  ctaLabel: string;
  stockStatus: string;
  shopUrl: string;
  automationName: string;
  postUrl: string | null;
}

interface PublicShopData {
  shop: {
    slug: string;
    title: string;
    bio: string;
  };
  products: ShopProduct[];
}

export default function PublicShopPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6 text-sm text-[#6E655F]">
          Loading shop...
        </div>
      }
    >
      <PublicShopContent />
    </Suspense>
  );
}

function PublicShopContent() {
  const params = useParams<{ slug: string }>();
  const slug = String(params?.slug || "");
  const [data, setData] = useState<PublicShopData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/proxy/public/shop/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Shop not found");
        }
        if (!cancelled) {
          setData(json.data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Shop unavailable");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const categories = useMemo(() => {
    const list = data?.products.map((p) => p.category) ?? [];
    return ["ALL", ...Array.from(new Set(list))];
  }, [data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.products ?? []).filter((p) => {
      const catOk = selectedCategory === "ALL" || p.category === selectedCategory;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.automationName.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [data, search, selectedCategory]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6 text-sm text-[#6E655F]">
        Loading shop...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-3">
        <ShoppingBag className="h-8 w-8 text-[#E1306C]" />
        <h1 className="text-lg font-bold text-[#161413]">Shop Not Available</h1>
        <p className="text-xs text-[#6E655F]">{error || "This shop is not published."}</p>
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-full bg-[#161413] px-4 py-2 text-xs font-semibold text-[#F7F1EC] hover:bg-[#2A2624] transition-colors"
        >
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#161413]">
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <header className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#161413] text-white">
            <ShoppingBag className="h-5 w-5" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {data.shop.title}
          </h1>
          {data.shop.bio && (
            <p className="text-xs sm:text-sm text-[#6E655F] max-w-md mx-auto">
              {data.shop.bio}
            </p>
          )}
        </header>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#827D87]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products or Reels..."
              className="w-full rounded-full border border-[#E6DFD8] bg-white pl-10 pr-4 py-2.5 text-xs sm:text-sm focus:border-[#161413] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#161413] text-white"
                    : "border border-[#E6DFD8] bg-white text-[#6E655F] hover:text-[#161413]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#E6DFD8] bg-white p-8 text-center text-xs text-[#6E655F]">
            No products matched your filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-[#E6DFD8] bg-white overflow-hidden flex flex-col"
              >
                <div className="aspect-[4/3] bg-[#F2EBE4] relative flex items-center justify-center overflow-hidden">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Package className="h-8 w-8 text-[#9A918A]" />
                  )}
                  <span
                    className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                      item.stockStatus === "OUT_OF_STOCK"
                        ? "bg-rose-50 border-rose-200 text-rose-700"
                        : "bg-emerald-50 border-emerald-200 text-emerald-700"
                    }`}
                  >
                    {item.stockStatus === "OUT_OF_STOCK" ? "Out of Stock" : "In Stock"}
                  </span>
                </div>
                <div className="p-4 flex flex-1 flex-col justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6E655F]">
                      {item.category}
                    </p>
                    <h2 className="text-sm font-bold text-[#161413] mt-0.5 line-clamp-2">
                      {item.name}
                    </h2>
                    {(item.discountPrice || item.price) && (
                      <p className="text-sm font-bold text-[#E1306C] mt-1">
                        {item.discountPrice || item.price}
                      </p>
                    )}
                  </div>

                  <a
                    href={item.shopUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#161413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E1306C] transition-colors"
                  >
                    <span>{item.ctaLabel}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        <footer className="pt-8 border-t border-[#E6DFD8] flex items-center justify-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs text-[#6E655F] hover:text-[#161413] transition-colors"
          >
            <span>Powered by</span>
            <BrandLogo size="sm" wordmark="Replyza" />
          </Link>
        </footer>
      </div>
    </div>
  );
}
