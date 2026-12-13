"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { apiRequest } from "@/lib/api-client";

const VISITOR_STORAGE_KEY = "replyza_visitor_id";

function getOrCreateVisitorId(): string {
  try {
    const existing = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `v_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function SiteVisitTracker() {
  const pathname = usePathname();
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin")) return;
    if (lastTrackedRef.current === pathname) return;
    lastTrackedRef.current = pathname;

    const visitorId = getOrCreateVisitorId();
    const referrer = typeof document !== "undefined" ? document.referrer || null : null;

    void apiRequest("/telemetry/visit", {
      method: "POST",
      body: JSON.stringify({
        visitorId,
        path: pathname,
        referrer,
      }),
    }).catch(() => {});
  }, [pathname]);

  return null;
}
