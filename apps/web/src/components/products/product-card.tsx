"use client";

import React from "react";
import { AffiliateProduct } from "@/types/automation";
import {
  Copy,
  Edit2,
  ExternalLink,
  Package,
  Tag,
  Trash2,
  Check,
  ShieldCheck,
  AlertTriangle,
  Link2Off,
} from "lucide-react";
import { toast } from "sonner";

interface ProductCardProps {
  product: AffiliateProduct;
  onEdit?: (product: AffiliateProduct) => void;
  onDuplicate?: (product: AffiliateProduct) => void;
  onDelete?: (product: AffiliateProduct) => void;
  onSelect?: (product: AffiliateProduct) => void;
  selected?: boolean;
  compact?: boolean;
}

export function formatDisplayPrice(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return /^\d/.test(trimmed) ? `₹${trimmed}` : trimmed;
}

export function ProductCard({
  product,
  onEdit,
  onDuplicate,
  onDelete,
  onSelect,
  selected = false,
  compact = false,
}: ProductCardProps) {
  const displayPrice = formatDisplayPrice(product.discountPrice || product.price);
  const strikePrice =
    product.discountPrice && product.price
      ? formatDisplayPrice(product.price)
      : null;

  return (
    <div
      onClick={onSelect ? () => onSelect(product) : undefined}
      role={onSelect ? "button" : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelect(product);
              }
            }
          : undefined
      }
      className={`group flex flex-col rounded-2xl border bg-[#FFFFFF] overflow-hidden transition-all duration-200 ${
        onSelect ? "cursor-pointer" : ""
      } ${
        selected
          ? "border-[#E1306C] ring-2 ring-[#E1306C]/20"
          : "border-[#E6DFD8] hover:border-[#D5CCC3]"
      }`}
    >
      {/* Product Image */}
      <div
        className={`relative w-full bg-[#F8F5F8] overflow-hidden ${
          compact ? "h-36" : "h-44"
        }`}
      >
        {product.imageUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center text-[#827D87] gap-1.5">
            <Package className="h-7 w-7 opacity-40" />
            <span className="text-[11px] font-medium opacity-70">No image</span>
          </div>
        )}

        {/* Category / Status badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
          {product.category && (
            <span className="rounded-md bg-white/90 backdrop-blur-xs px-2 py-0.5 text-[10px] font-semibold text-[#17131D] border border-[#17131D]/8">
              {product.category}
            </span>
          )}
          {product.discountInfo && (
            <span className="rounded-md bg-[#E1306C] px-2 py-0.5 text-[10px] font-semibold text-white">
              {product.discountInfo}
            </span>
          )}
        </div>

        {selected && (
          <div className="absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#17131D] text-white shadow-xs">
            <Check className="h-3.5 w-3.5" />
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-sm font-semibold text-[#17131D] line-clamp-2 leading-snug">
            {product.name}
          </h3>
        </div>

        {(product.brand || product.affiliatePartner) && (
          <p className="mt-1 text-[11px] text-[#827D87] truncate">
            {product.brand ? `Brand: ${product.brand}` : ""}
            {product.brand && product.affiliatePartner ? " · " : ""}
            {product.affiliatePartner ? `Partner: ${product.affiliatePartner}` : ""}
          </p>
        )}

        {/* Pricing + Coupon */}
        {(displayPrice || product.couponCode || product.previousPrice) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {displayPrice && (
              <span className="text-sm font-bold text-[#17131D]">
                {displayPrice}
              </span>
            )}
            {strikePrice && (
              <span className="text-xs text-[#827D87] line-through">
                {strikePrice}
              </span>
            )}
            {product.previousPrice && product.previousPrice !== product.price && (
              <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                Was {product.previousPrice}
              </span>
            )}
            {product.couponCode && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-amber-800">
                <Tag className="h-2.5 w-2.5" />
                {product.couponCode}
              </span>
            )}
          </div>
        )}

        {product.description && (
          <p className="mt-2 text-xs text-[#827D87] line-clamp-2 leading-relaxed">
            {product.description}
          </p>
        )}

        {/* Link Health Badge */}
        {product.linkStatus && product.linkStatus !== "UNCHECKED" && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {product.linkStatus === "HEALTHY" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3 w-3" />
                Affiliate Verified{product.affiliateNetwork && product.affiliateNetwork !== "NONE" ? ` (${product.affiliateNetwork})` : ""}
              </span>
            )}
            {product.linkStatus === "DIRECT_NO_COMMISSION" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                <AlertTriangle className="h-3 w-3" />
                No Commission / Direct Link
              </span>
            )}
            {product.linkStatus === "BROKEN" && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700"
                title={product.lastCheckError || undefined}
              >
                <Link2Off className="h-3 w-3" />
                Link Broken
              </span>
            )}
            {product.stockStatus === "IN_STOCK" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                In Stock
              </span>
            )}
            {product.stockStatus === "OUT_OF_STOCK" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                Out of Stock
              </span>
            )}
            {typeof product.watcherCount === "number" && product.watcherCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                {product.watcherCount} watching
              </span>
            )}
          </div>
        )}
        {(!product.linkStatus || product.linkStatus === "UNCHECKED") &&
          product.stockStatus &&
          product.stockStatus !== "UNKNOWN" && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  product.stockStatus === "IN_STOCK"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-rose-50 border-rose-200 text-rose-700"
                }`}
              >
                {product.stockStatus === "IN_STOCK" ? "In Stock" : "Out of Stock"}
              </span>
            </div>
          )}

        {/* Link preview + One-click Copy */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <a
            href={product.affiliateUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 text-[11px] text-[#E1306C] hover:underline truncate min-w-0"
            title={product.affiliateUrl}
          >
            <ExternalLink className="h-3 w-3 shrink-0" />
            <span className="font-mono-num truncate">{product.affiliateUrl}</span>
          </a>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigator.clipboard?.writeText(product.affiliateUrl);
              toast.success("Affiliate URL copied");
            }}
            className="p-1 rounded-md text-[#6E655F] hover:text-[#161413] hover:bg-[#F2EBE4] shrink-0 cursor-pointer"
            title="Copy affiliate URL"
          >
            <Copy className="h-3 w-3" />
          </button>
        </div>

        {/* Actions Footer */}
        <div className="mt-auto pt-3.5 border-t border-[#17131D]/6 flex items-center justify-between gap-2">
          {onSelect ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(product);
              }}
              className={`w-full rounded-xl py-2 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                selected
                  ? "bg-[#17131D] text-white"
                  : "bg-[#F8F5F8] text-[#17131D] hover:bg-[#17131D] hover:text-white"
              }`}
            >
              {selected ? "Selected" : "Select Product"}
            </button>
          ) : (
            <>
              <span className="inline-flex items-center rounded-lg bg-[#F8F5F8] px-2.5 py-1 text-[11px] font-semibold text-[#17131D]">
                {product.ctaLabel || "Shop Now"}
              </span>
              <div className="flex items-center gap-1">
                {onEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(product)}
                    className="p-1.5 rounded-lg text-[#827D87] hover:text-[#17131D] hover:bg-[#F8F5F8] transition-colors cursor-pointer"
                    title="Edit product"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDuplicate && (
                  <button
                    type="button"
                    onClick={() => onDuplicate(product)}
                    className="p-1.5 rounded-lg text-[#827D87] hover:text-[#17131D] hover:bg-[#F8F5F8] transition-colors cursor-pointer"
                    title="Duplicate product"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
                {onDelete && (
                  <button
                    type="button"
                    onClick={() => onDelete(product)}
                    className="p-1.5 rounded-lg text-[#827D87] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Delete product"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
