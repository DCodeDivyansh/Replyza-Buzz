import React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
  wordmark?: string;
  variant?: "dark" | "light" | "auto";
  priority?: boolean;
  className?: string;
  wordmarkClassName?: string;
}

const SIZE_CONFIG = {
  sm: {
    badge: "h-7 w-7 rounded-lg p-1",
    iconOnly: "h-7 w-7",
    px: 28,
    text: "text-sm",
    gap: "gap-2",
  },
  md: {
    badge: "h-9 w-9 rounded-xl p-1.5",
    iconOnly: "h-9 w-9",
    px: 36,
    text: "text-base",
    gap: "gap-2.5",
  },
  lg: {
    badge: "h-11 w-11 rounded-xl p-1.5",
    iconOnly: "h-11 w-11",
    px: 44,
    text: "text-xl",
    gap: "gap-3",
  },
} as const;

export function BrandLogo({
  size = "md",
  showWordmark = true,
  wordmark = "Replyza Buzz",
  variant = "auto",
  priority = false,
  className,
  wordmarkClassName,
}: BrandLogoProps) {
  const cfg = SIZE_CONFIG[size];
  const needsDarkBadge = variant === "light" || variant === "auto";

  return (
    <span
      className={cn(
        "inline-flex items-center select-none shrink-0",
        cfg.gap,
        className
      )}
    >
      <span
        className={cn(
          "inline-flex items-center justify-center shrink-0 overflow-hidden",
          needsDarkBadge
            ? cn("bg-zinc-950 shadow-2xs ring-1 ring-black/10", cfg.badge)
            : cfg.iconOnly
        )}
      >
        <Image
          src="/logo.png"
          alt="Replyza"
          width={cfg.px}
          height={cfg.px}
          priority={priority}
          className="h-full w-full object-contain"
        />
      </span>
      {showWordmark && (
        <span
          className={cn(
            "font-display font-bold tracking-tight whitespace-nowrap",
            variant === "dark" ? "text-white" : "text-[#161413]",
            cfg.text,
            wordmarkClassName
          )}
        >
          {wordmark}
        </span>
      )}
    </span>
  );
}
