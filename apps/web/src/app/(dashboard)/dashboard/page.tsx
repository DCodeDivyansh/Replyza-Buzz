"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import type {
  AnalyticsOverview,
  AnalyticsRankings,
  Automation,
  CommissionAnalytics,
  ExecutionListResponse,
  ExecutionRecord,
  InstagramAccountInfo,
  OwnerAlert,
} from "@/types/automation";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/feedback/empty-state";
import { formatDate } from "@/lib/utils";
import { toast } from "sonner";
import {
  Bot,
  Plus,
  ArrowRight,
  AlertTriangle,
  Activity,
  Pause,
  Play,
  Send,
  ShoppingBag,
  UserCheck,
  MessageSquare,
  Link2Off,
  RefreshCw,
  Download,
  MousePointerClick,
  BarChart3,
  IndianRupee,
  Upload,
} from "lucide-react";

interface BrokenProductAlert {
  id: string;
  name: string;
  affiliateUrl: string;
  lastCheckError: string | null;
  automations: Array<{ id: string; name: string; status: string }>;
}

interface LinkAlertsResponse {
  brokenProducts: BrokenProductAlert[];
  directProductsCount: number;
  ownerAlerts: OwnerAlert[];
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [accounts, setAccounts] = useState<InstagramAccountInfo[]>([]);
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [totalExecutions, setTotalExecutions] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [linkAlerts, setLinkAlerts] = useState<LinkAlertsResponse | null>(null);
  const [swapTarget, setSwapTarget] = useState<BrokenProductAlert | null>(null);
  const [swapUrl, setSwapUrl] = useState("");
  const [isSwapping, setIsSwapping] = useState(false);
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d" | "90d">("30d");
  const [analyticsOverview, setAnalyticsOverview] = useState<AnalyticsOverview | null>(null);
  const [analyticsRankings, setAnalyticsRankings] = useState<AnalyticsRankings | null>(null);
  const [commissionData, setCommissionData] = useState<CommissionAnalytics | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvNetwork, setCsvNetwork] = useState<"CUELINKS" | "EARNKARO" | "MEESHO">("CUELINKS");
  const [isImportingCsv, setIsImportingCsv] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchDashboardData() {
      try {
        const [autoRes, accRes, execRes, alertsRes] = await Promise.all([
          apiRequest<Automation[]>("/automations"),
          apiRequest<InstagramAccountInfo[]>("/instagram/accounts").catch(() => null),
          apiRequest<ExecutionListResponse>("/automations/executions?limit=12").catch(() => null),
          apiRequest<LinkAlertsResponse>("/products/link-alerts").catch(() => null),
        ]);

        if (!cancelled) {
          setAutomations(autoRes.data || []);
          if (accRes?.data) setAccounts(accRes.data);
          if (execRes?.data) {
            setExecutions(execRes.data.items);
            setTotalExecutions(execRes.data.pagination.total);
          }
          if (alertsRes?.data) {
            setLinkAlerts(alertsRes.data);
          }
        }
      } catch {
        if (!cancelled) {
          setError("Unable to load dashboard data at this time.");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    void fetchDashboardData();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiRequest<AnalyticsOverview>(`/analytics/overview?range=${analyticsRange}`).catch(() => null),
      apiRequest<AnalyticsRankings>(`/analytics/rankings?range=${analyticsRange}`).catch(() => null),
      apiRequest<CommissionAnalytics>(`/analytics/commissions?range=${analyticsRange}`).catch(() => null),
    ]).then(([ov, rk, cm]) => {
      if (cancelled) return;
      if (ov?.data) setAnalyticsOverview(ov.data);
      if (rk?.data) setAnalyticsRankings(rk.data);
      if (cm?.data) setCommissionData(cm.data);
    });
    return () => {
      cancelled = true;
    };
  }, [analyticsRange]);

  const handleQuickToggle = async (auto: Automation) => {
    const next = auto.status === "ACTIVE" ? "PAUSED" : "ACTIVE";
    setTogglingId(auto.id);
    try {
      await apiRequest(`/automations/${auto.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: next }),
      });
      setAutomations((prev) =>
        prev.map((a) => (a.id === auto.id ? { ...a, status: next } : a))
      );
      toast.success(next === "ACTIVE" ? "Automation activated" : "Automation paused");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to toggle status");
    } finally {
      setTogglingId(null);
    }
  };

  const handleSwapLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapTarget || !swapUrl.trim()) return;
    setIsSwapping(true);
    try {
      await apiRequest(`/products/${swapTarget.id}/swap-link`, {
        method: "PATCH",
        body: JSON.stringify({ affiliateUrl: swapUrl.trim() }),
      });
      toast.success("Product link updated and verified across active automations");
      setSwapTarget(null);
      setSwapUrl("");
      const refreshed = await apiRequest<LinkAlertsResponse>("/products/link-alerts").catch(() => null);
      if (refreshed?.data) setLinkAlerts(refreshed.data);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to swap link");
    } finally {
      setIsSwapping(false);
    }
  };

  const handleImportCommissionCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setIsImportingCsv(true);
    try {
      const res = await apiRequest<{ imported: number }>("/commissions/import-csv", {
        method: "POST",
        body: JSON.stringify({ csvText, defaultNetwork: csvNetwork }),
      });
      toast.success(`Imported ${res.data?.imported ?? 0} commission row(s)`);
      setCsvModalOpen(false);
      setCsvText("");
      const cm = await apiRequest<CommissionAnalytics>(`/analytics/commissions?range=${analyticsRange}`).catch(() => null);
      if (cm?.data) setCommissionData(cm.data);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to import CSV");
    } finally {
      setIsImportingCsv(false);
    }
  };

  const activeCount = automations.filter((a) => a.status === "ACTIVE").length;
  const dmsSent = executions.filter((e) => e.privateReplyStatus === "SUCCESS").length;
  const followVerified = executions.filter(
    (e) => e.followVerificationOutcome === "VERIFIED"
  ).length;
  const attachedProducts = automations.reduce(
    (sum, a) => sum + (a.products?.length ?? (a.dmLink ? 1 : 0)),
    0
  );

  const needsReconnect = accounts.some((a) => a.status === "NEEDS_RECONNECT");

  const kpis = [
    {
      label: "Comments Matched",
      value: isLoading ? "—" : totalExecutions,
      badge: isLoading ? "…" : `${activeCount} active`,
      icon: MessageSquare,
    },
    {
      label: "DMs Sent",
      value: isLoading ? "—" : dmsSent,
      badge: "Meta API",
      icon: Send,
    },
    {
      label: "Follow-Gate Verified",
      value: isLoading ? "—" : followVerified,
      badge: "Quick Reply",
      icon: UserCheck,
    },
    {
      label: "Product Links Active",
      value: isLoading ? "—" : attachedProducts,
      badge: "UTM Safe",
      icon: ShoppingBag,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Editorial Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E655F]">
            CREATOR WORKSPACE
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#161413] mt-0.5">
            Welcome back, {user?.email.split("@")[0]}
          </h2>
        </div>

        <Link
          href="/automations/new"
          className="group self-start sm:self-auto inline-flex items-center gap-2.5 rounded-full bg-[#161413] pl-5 pr-2 py-2 text-xs sm:text-sm font-semibold text-[#F7F1EC] hover:bg-[#2A2624] transition-colors"
        >
          <span>Create Automation</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E1306C] text-white transition-transform duration-300 group-hover:rotate-90">
            <Plus className="h-3.5 w-3.5" />
          </span>
        </Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {needsReconnect && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F77737]/40 bg-[#FDF2EE] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs text-[#161413]">
            <AlertTriangle className="h-4 w-4 text-[#F77737] shrink-0" />
            <span>
              An Instagram account token expired or needs reconnection.
            </span>
          </div>
          <Link
            href="/instagram"
            className="rounded-full bg-[#161413] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E1306C] transition-colors"
          >
            Reconnect
          </Link>
        </div>
      )}

      {linkAlerts && linkAlerts.brokenProducts.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-rose-800">
            <Link2Off className="h-4 w-4 shrink-0" />
            <span>
              Link Health Alert: {linkAlerts.brokenProducts.length} broken product link
              {linkAlerts.brokenProducts.length === 1 ? "" : "s"} detected
            </span>
          </div>
          <div className="space-y-2">
            {linkAlerts.brokenProducts.map((bp) => {
              const autoNames = bp.automations.map((a) => a.name).join(", ");
              return (
                <div
                  key={bp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#161413] truncate">
                      Link broken — {autoNames || bp.name}
                    </p>
                    <p className="text-[11px] text-[#6E655F] truncate">
                      Product: {bp.name} ({bp.lastCheckError || "unreachable"})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSwapTarget(bp);
                      setSwapUrl(bp.affiliateUrl);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#161413] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#E1306C] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Swap Link
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        title="Swap Broken Affiliate Link"
        description={
          swapTarget
            ? `Replace the broken link for "${swapTarget.name}" across all active automations and re-verify immediately.`
            : undefined
        }
      >
        <form onSubmit={handleSwapLink} className="space-y-4">
          <Input
            label="New Affiliate URL *"
            value={swapUrl}
            onChange={(e) => setSwapUrl(e.target.value)}
            placeholder="https://linksredirect.com/?pub_id=...&url=..."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSwapTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isSwapping}>
              Save &amp; Verify Link
            </Button>
          </div>
        </form>
      </Modal>

      {linkAlerts &&
        linkAlerts.ownerAlerts.filter(
          (a) => a.type === "PRICE_CHANGED" || a.type === "OUT_OF_STOCK" || a.type === "BINDING_FAILED"
        ).length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 space-y-1.5">
            <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Product &amp; Automation Alerts
            </p>
            {linkAlerts.ownerAlerts
              .filter(
                (a) =>
                  a.type === "PRICE_CHANGED" ||
                  a.type === "OUT_OF_STOCK" ||
                  a.type === "BINDING_FAILED"
              )
              .slice(0, 5)
              .map((alert) => (
                <p key={alert.id} className="text-xs text-amber-800">
                  • <span className="font-semibold">{alert.title}:</span> {alert.message}
                </p>
              ))}
          </div>
        )}

      {/* 4-Column KPI Stat Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="rounded-2xl border border-[#E6DFD8] bg-[#FFFFFF] p-5 flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#6E655F]">
                  {kpi.label}
                </span>
                <span className="h-7 w-7 rounded-full bg-[#FCE8EC] text-[#E1306C] flex items-center justify-center">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#161413]">
                  {kpi.value}
                </span>
                <span className="font-mono-num rounded-full bg-[#FCE8EC] text-[#E1306C] px-2.5 py-0.5 text-[10px] font-semibold">
                  {kpi.badge}
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Split Main Grid (8 cols / 4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Automations Performance Table */}
        <div className="lg:col-span-8 rounded-2xl border border-[#E6DFD8] bg-[#FFFFFF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6DFD8] flex items-center justify-between">
            <div>
              <p className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6E655F]">
                WORKFLOWS
              </p>
              <h3 className="font-display text-sm sm:text-base font-bold text-[#161413]">
                Automations Performance
              </h3>
            </div>
            <Link
              href="/automations"
              className="text-xs font-semibold text-[#E1306C] hover:underline flex items-center gap-1"
            >
              View all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {isLoading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 rounded-xl bg-[#F2EBE4] animate-pulse" />
              ))}
            </div>
          ) : automations.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<Bot className="h-5 w-5" />}
                title="No automations created yet"
                description="Build your first Instagram comment-to-DM flow to send product links automatically."
                action={
                  <Link
                    href="/automations/new"
                    className="inline-flex items-center gap-2 rounded-full bg-[#161413] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E1306C] transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Create Automation
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E6DFD8] bg-[#F7F1EC]/60 font-mono-num text-[10px] uppercase tracking-wider text-[#6E655F]">
                    <th className="py-2.5 px-5 font-semibold">Automation</th>
                    <th className="py-2.5 px-4 font-semibold">Keywords</th>
                    <th className="py-2.5 px-4 font-semibold">Products</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DFD8] text-xs">
                  {[...automations]
                    .sort((a, b) => {
                      const rank = (s: string) =>
                        s === "ACTIVE" ? 0 : s === "SCHEDULED" ? 1 : 2;
                      return rank(a.status) - rank(b.status);
                    })
                    .slice(0, 12)
                    .map((auto) => {
                    const prodCount = auto.products?.length ?? (auto.dmLink ? 1 : 0);
                    return (
                      <tr key={auto.id} className="hover:bg-[#F7F1EC]/50 transition-colors">
                        <td className="py-3.5 px-5">
                          <Link
                            href={`/automations/${auto.id}`}
                            className="font-semibold text-[#161413] hover:text-[#E1306C] transition-colors"
                          >
                            {auto.name}
                          </Link>
                          <div className="font-mono-num text-[10px] text-[#6E655F] mt-0.5">
                            {auto.mediaId ? "Specific Post" : "All Posts & Reels"}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {auto.triggerType === "ANY_COMMENT" ? (
                            <span className="font-mono-num rounded-full bg-[#FCE8EC] text-[#E1306C] px-2.5 py-0.5 text-[10px] font-semibold">
                              ANY
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {auto.keywords.slice(0, 2).map((kw) => (
                                <span
                                  key={kw}
                                  className="font-mono-num rounded-full bg-[#FCE8EC] text-[#E1306C] px-2.5 py-0.5 text-[10px] font-semibold"
                                >
                                  {kw}
                                </span>
                              ))}
                              {auto.keywords.length > 2 && (
                                <span className="font-mono-num text-[10px] text-[#6E655F]">
                                  +{auto.keywords.length - 2}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono-num font-semibold text-[#161413]">
                          {prodCount}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            type="button"
                            disabled={togglingId === auto.id}
                            onClick={() => handleQuickToggle(auto)}
                            className="inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            title="Toggle Active / Paused"
                          >
                            <Badge status={auto.status} />
                            {auto.status === "ACTIVE" ? (
                              <Pause className="h-3 w-3 text-[#6E655F]" />
                            ) : (
                              <Play className="h-3 w-3 text-[#6E655F]" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Live Webhook Activity Feed */}
        <div className="lg:col-span-4 rounded-2xl border border-[#E6DFD8] bg-[#FFFFFF] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6DFD8] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#E1306C]" />
              <h3 className="font-display text-sm sm:text-base font-bold text-[#161413]">
                Webhook Stream
              </h3>
            </div>
            <Link
              href="/activity"
              className="font-mono-num text-[11px] font-semibold text-[#6E655F] hover:text-[#161413]"
            >
              Logs →
            </Link>
          </div>

          {isLoading ? (
            <div className="p-5 space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 rounded-xl bg-[#F2EBE4] animate-pulse" />
              ))}
            </div>
          ) : executions.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6E655F]">
              No comment webhooks received yet. Activate an automation and comment on a Reel to see live events.
            </div>
          ) : (
            <div className="divide-y divide-[#E6DFD8]">
              {executions.slice(0, 6).map((exec, idx) => (
                <motion.div
                  key={exec.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.04, duration: 0.25 }}
                  className="p-4 hover:bg-[#F7F1EC]/50 transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#161413] truncate">
                      @{exec.webhookEvent.commenterUsername || "ig_user"}
                    </span>
                    <span className="font-mono-num text-[10px] text-[#6E655F] shrink-0">
                      {formatDate(exec.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6E655F] truncate">
                    commented &ldquo;{exec.webhookEvent.commentText}&rdquo;
                  </p>
                  <div className="flex items-center justify-between pt-0.5">
                    <span className="text-[10px] font-medium text-[#161413] truncate">
                      {exec.automation.name}
                    </span>
                    <Badge
                      variant={
                        exec.status === "COMPLETED"
                          ? "active"
                          : exec.status === "FAILED"
                          ? "danger"
                          : "default"
                      }
                    >
                      {exec.status}
                    </Badge>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Funnel Analytics, Rankings & CSV Export */}
      <div className="rounded-2xl border border-[#E6DFD8] bg-[#FFFFFF] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6E655F]">
              FUNNEL ANALYTICS
            </p>
            <h3 className="font-display text-sm sm:text-base font-bold text-[#161413] flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#E1306C]" />
              Conversion &amp; Click Tracking
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-[#E6DFD8] bg-[#FAF8F5] p-0.5 text-xs">
              {(["7d", "30d", "90d"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAnalyticsRange(r)}
                  className={`rounded-full px-3 py-1 font-semibold cursor-pointer ${
                    analyticsRange === r
                      ? "bg-[#161413] text-white"
                      : "text-[#6E655F] hover:text-[#161413]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <a
              href={`/api/proxy/analytics/export?range=${analyticsRange}`}
              download={`replyza-analytics-${analyticsRange}.csv`}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DFD8] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#161413] hover:bg-[#FAF8F5]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          </div>
        </div>

        {analyticsOverview && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Comments", value: analyticsOverview.commentsReceived },
              { label: "DMs Sent", value: analyticsOverview.dmsSent },
              { label: "Delivered", value: analyticsOverview.dmsDelivered },
              { label: "Read", value: analyticsOverview.dmsRead },
              {
                label: `Link Clicks (${analyticsOverview.ctrPct}% CTR)`,
                value: analyticsOverview.linkClicks,
                icon: MousePointerClick,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#E6DFD8] bg-[#FAF8F5] p-3.5"
              >
                <p className="text-[11px] font-medium text-[#6E655F]">{item.label}</p>
                <p className="font-mono-num text-xl font-bold text-[#161413] mt-1">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        )}

        {analyticsOverview?.platformBreakdown && analyticsOverview.platformBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#6E655F]">
              By Platform:
            </span>
            {analyticsOverview.platformBreakdown.map((p) => (
              <span
                key={p.platform}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DFD8] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#161413]"
              >
                {p.platform === "FACEBOOK" ? "Facebook" : "Instagram"}:{" "}
                <strong className="font-mono-num">{p.count}</strong>
              </span>
            ))}
          </div>
        )}

        {analyticsOverview?.surfaceBreakdown && analyticsOverview.surfaceBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#6E655F]">
              By Trigger Surface:
            </span>
            {analyticsOverview.surfaceBreakdown.map((s) => (
              <span
                key={s.surface}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DFD8] bg-[#FAF8F5] px-2.5 py-0.5 text-[11px] font-medium text-[#161413]"
              >
                {s.surface.replace(/_/g, " ")}:{" "}
                <strong className="font-mono-num">{s.count}</strong>
              </span>
            ))}
          </div>
        )}

        {analyticsRankings && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[#E6DFD8] p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[#161413]">Top Posts / Reels</h4>
              {analyticsRankings.topPosts.length === 0 ? (
                <p className="text-xs text-[#6E655F]">No post data in this range.</p>
              ) : (
                <div className="space-y-2">
                  {analyticsRankings.topPosts.slice(0, 5).map((p) => (
                    <div
                      key={p.automationId}
                      className="flex items-center justify-between text-xs border-b border-[#E6DFD8]/60 pb-1.5 last:border-0"
                    >
                      <span className="font-medium text-[#161413] truncate pr-2">
                        {p.name}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#6E655F] shrink-0">
                        {p.clicks} clicks ({p.ctrPct}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E6DFD8] p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[#161413]">Top Products</h4>
              {analyticsRankings.topProducts.length === 0 ? (
                <p className="text-xs text-[#6E655F]">No product clicks in this range.</p>
              ) : (
                <div className="space-y-2">
                  {analyticsRankings.topProducts.slice(0, 5).map((prod) => (
                    <div
                      key={prod.productId}
                      className="flex items-center justify-between text-xs border-b border-[#E6DFD8]/60 pb-1.5 last:border-0"
                    >
                      <span className="font-medium text-[#161413] truncate pr-2">
                        {prod.name}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#6E655F] shrink-0">
                        {prod.clicks} clicks
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E6DFD8] p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-[#161413]">Best Posting Times (UTC)</h4>
              {analyticsRankings.bestHours.length === 0 ? (
                <p className="text-xs text-[#6E655F]">Not enough activity yet.</p>
              ) : (
                <div className="space-y-2">
                  {analyticsRankings.bestHours.map((h) => (
                    <div
                      key={h.hourUtc}
                      className="flex items-center justify-between text-xs border-b border-[#E6DFD8]/60 pb-1.5 last:border-0"
                    >
                      <span className="font-medium text-[#161413]">
                        {String(h.hourUtc).padStart(2, "0")}:00 UTC
                      </span>
                      <span className="font-mono-num text-[11px] text-[#6E655F]">
                        {h.count} comments
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Commission & Revenue Dashboard */}
      <div className="rounded-2xl border border-[#E6DFD8] bg-[#FFFFFF] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.08em] text-[#6E655F]">
              AFFILIATE REVENUE
            </p>
            <h3 className="font-display text-sm sm:text-base font-bold text-[#161413] flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-emerald-600" />
              Commission &amp; Earnings Per Click
            </h3>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setCsvModalOpen(true)}
            className="gap-1.5 rounded-full"
          >
            <Upload className="h-3.5 w-3.5" />
            Import Affiliate Report (CSV)
          </Button>
        </div>

        {commissionData && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#E6DFD8] bg-[#FAF8F5] p-3.5">
                <p className="text-[11px] font-medium text-[#6E655F]">Confirmed Earnings</p>
                <p className="font-mono-num text-xl font-bold text-emerald-700 mt-1">
                  ₹{commissionData.confirmedEarnings.toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6DFD8] bg-[#FAF8F5] p-3.5">
                <p className="text-[11px] font-medium text-[#6E655F]">Pending Earnings</p>
                <p className="font-mono-num text-xl font-bold text-amber-700 mt-1">
                  ₹{commissionData.pendingEarnings.toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl border border-[#E6DFD8] bg-[#FAF8F5] p-3.5">
                <p className="text-[11px] font-medium text-[#6E655F]">Average EPC</p>
                <p className="font-mono-num text-xl font-bold text-[#161413] mt-1">
                  ₹{commissionData.avgEpc.toFixed(2)} / click
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#E6DFD8] p-4 space-y-2">
                <h4 className="text-xs font-bold text-[#161413]">Top Earning Posts / Reels</h4>
                {commissionData.topEarningPosts.length === 0 ? (
                  <p className="text-xs text-[#6E655F]">No post commission data yet.</p>
                ) : (
                  commissionData.topEarningPosts.slice(0, 5).map((p) => (
                    <div key={p.automationId} className="flex items-center justify-between text-xs border-b border-[#E6DFD8]/60 pb-1.5 last:border-0">
                      <span className="font-medium text-[#161413] truncate pr-2">{p.name}</span>
                      <span className="font-mono-num text-[11px] text-[#6E655F] shrink-0">
                        ₹{p.earnings.toFixed(2)} ({p.clicks} clicks · ₹{p.epc.toFixed(2)} EPC)
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-[#E6DFD8] p-4 space-y-2">
                <h4 className="text-xs font-bold text-[#161413]">Top Earning Products</h4>
                {commissionData.topEarningProducts.length === 0 ? (
                  <p className="text-xs text-[#6E655F]">No product commission data yet.</p>
                ) : (
                  commissionData.topEarningProducts.slice(0, 5).map((prod) => (
                    <div key={prod.productId} className="flex items-center justify-between text-xs border-b border-[#E6DFD8]/60 pb-1.5 last:border-0">
                      <span className="font-medium text-[#161413] truncate pr-2">{prod.name}</span>
                      <span className="font-mono-num text-[11px] text-[#6E655F] shrink-0">
                        ₹{prod.earnings.toFixed(2)} ({prod.clicks} clicks · ₹{prod.epc.toFixed(2)} EPC)
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>

      <Modal
        isOpen={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Import Affiliate Commission Report (CSV)"
        description="Paste your EarnKaro, Meesho Creator, or Cuelinks CSV export to attribute earnings to posts and products."
      >
        <form onSubmit={handleImportCommissionCsv} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#161413]">
              Default Affiliate Network
            </label>
            <select
              value={csvNetwork}
              onChange={(e) => setCsvNetwork(e.target.value as "CUELINKS" | "EARNKARO" | "MEESHO")}
              className="w-full rounded-xl border border-[#E6DFD8] bg-white px-3 py-2 text-xs text-[#161413]"
            >
              <option value="CUELINKS">Cuelinks</option>
              <option value="EARNKARO">EarnKaro</option>
              <option value="MEESHO">Meesho Creator</option>
            </select>
          </div>
          <Textarea
            label="CSV Content"
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Order ID,Commission,Status,Date,Product&#10;ORD-101,145.50,Confirmed,2026-12-10,Glow Serum"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCsvModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isImportingCsv}>
              Import Commissions
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
