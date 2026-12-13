"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Eye,
  Globe,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  Zap,
} from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ErrorAlert } from "@/components/feedback/error-alert";
import { formatDate, formatDateTime } from "@/lib/utils";
import { BrandLogo } from "@/components/brand/brand-logo";

type AdminRange = "7d" | "30d" | "90d";

interface AdminOverviewData {
  range: AdminRange;
  traffic: {
    totalPageViews: number;
    uniqueVisitors: number;
    todayVisitors: number;
  };
  users: {
    totalUsers: number;
    newSignups: number;
    totalLogins: number;
    failedLogins: number;
    dau: number;
    wau: number;
  };
  platform: {
    connectedInstagramAccounts: number;
    connectedFacebookPages: number;
    activeAutomations: number;
    totalDmsSent: number;
    totalTrackedClicks: number;
    totalCommissions: number;
  };
  dailySeries: Array<{
    date: string;
    visits: number;
    uniqueVisitors: number;
    signups: number;
    logins: number;
  }>;
}

interface AdminTrafficData {
  range: AdminRange;
  topPages: Array<{ path: string; views: number; uniqueVisitors: number }>;
  topReferrers: Array<{ referrer: string; visits: number }>;
  deviceBreakdown: Array<{
    deviceType: "MOBILE" | "DESKTOP" | "TABLET" | "OTHER";
    count: number;
  }>;
}

interface AdminUsersData {
  items: Array<{
    id: string;
    email: string;
    createdAt: string;
    lastLoginAt: string | null;
    loginCount: number;
    instagramAccountsCount: number;
    facebookPagesCount: number;
    automationsCount: number;
  }>;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface AdminLoginItem {
  id: string;
  userId: string | null;
  email: string;
  ipAddress: string | null;
  userAgent: string | null;
  success: boolean;
  failureReason: string | null;
  createdAt: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, isAuthenticated } = useAuth();

  const [range, setRange] = useState<AdminRange>("30d");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [traffic, setTraffic] = useState<AdminTrafficData | null>(null);
  const [usersData, setUsersData] = useState<AdminUsersData | null>(null);
  const [logins, setLogins] = useState<AdminLoginItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (authLoading || !isAuthenticated || !user?.isSuperAdmin) return;
    let cancelled = false;

    Promise.all([
      apiRequest<AdminOverviewData>(`/admin/overview?range=${range}`),
      apiRequest<AdminTrafficData>(`/admin/traffic?range=${range}`),
      apiRequest<AdminUsersData>(
        `/admin/users?search=${encodeURIComponent(debouncedSearch)}&page=${page}&limit=25`
      ),
      apiRequest<AdminLoginItem[]>("/admin/logins?limit=50"),
    ])
      .then(([ovRes, trRes, usrRes, lgRes]) => {
        if (cancelled) return;
        if (ovRes.data) setOverview(ovRes.data);
        if (trRes.data) setTraffic(trRes.data);
        if (usrRes.data) setUsersData(usrRes.data);
        if (lgRes.data) setLogins(lgRes.data);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "Failed to load admin insights."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, user?.isSuperAdmin, range, debouncedSearch, page, refreshTick]);

  if (authLoading || (!isAuthenticated && !error)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F1EC]">
        <Spinner size="md" label="Checking super-admin access..." />
      </div>
    );
  }

  if (!user?.isSuperAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F1EC] px-4">
        <Card className="max-w-md w-full border-[#E6DFD8] bg-white">
          <CardContent className="p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-[#161413]">
              403 — Access Denied
            </h1>
            <p className="text-xs text-[#6E655F]">
              This area is restricted to Replyza super-administrators. Your account (
              <span className="font-mono">{user?.email}</span>) does not have super-admin permissions.
            </p>
            <Link href="/dashboard" className="inline-block">
              <Button size="sm" variant="secondary" className="gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Dashboard
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const maxDailyVisits = Math.max(
    1,
    ...(overview?.dailySeries.map((d) => d.visits) ?? [1])
  );
  const totalDevices = Math.max(
    1,
    traffic?.deviceBreakdown.reduce((sum, d) => sum + d.count, 0) ?? 1
  );

  return (
    <div className="min-h-screen bg-[#F7F1EC] text-[#161413]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <Link href="/dashboard" className="inline-flex items-center">
                <BrandLogo size="sm" priority />
              </Link>
              <span className="text-[#D5CCC3]">|</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C]">
                <Lock className="h-3 w-3" />
                Super Admin
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#6E655F] mb-1">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 hover:text-[#161413]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight">
              Website &amp; Platform Insights
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E6DFD8] bg-white p-1">
              {(["7d", "30d", "90d"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setLoadingData(true);
                    setRange(r);
                  }}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    range === r
                      ? "bg-[#161413] text-[#F7F1EC]"
                      : "text-[#6E655F] hover:text-[#161413]"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <Button
              size="sm"
              variant="secondary"
              isLoading={loadingData}
              onClick={() => {
                setLoadingData(true);
                setRefreshTick((t) => t + 1);
              }}
              className="gap-1.5"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        </div>

        {error && <ErrorAlert message={error} />}

        {/* KPI Cards */}
        {overview && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Unique Visitors ({overview.range})
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {overview.traffic.uniqueVisitors.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-1">
                    Today: <strong className="text-[#161413]">{overview.traffic.todayVisitors}</strong>
                  </p>
                </div>
                <Globe className="h-5 w-5 text-[#E1306C]" />
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Total Page Views ({overview.range})
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {overview.traffic.totalPageViews.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-1">
                    Bots &amp; /admin excluded
                  </p>
                </div>
                <Eye className="h-5 w-5 text-indigo-600" />
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Registered Users
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {overview.users.totalUsers.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-1">
                    +{overview.users.newSignups} new in {overview.range}
                  </p>
                </div>
                <Users className="h-5 w-5 text-emerald-600" />
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Logins &amp; Active Users
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {overview.users.totalLogins.toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-1">
                    DAU: <strong>{overview.users.dau}</strong> · WAU:{" "}
                    <strong>{overview.users.wau}</strong> · Failed:{" "}
                    <strong className="text-red-600">{overview.users.failedLogins}</strong>
                  </p>
                </div>
                <LogIn className="h-5 w-5 text-amber-600" />
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Connected Channels
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {(
                      overview.platform.connectedInstagramAccounts +
                      overview.platform.connectedFacebookPages
                    ).toLocaleString()}
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-1">
                    IG: <strong>{overview.platform.connectedInstagramAccounts}</strong> · FB:{" "}
                    <strong>{overview.platform.connectedFacebookPages}</strong>
                  </p>
                </div>
                <Activity className="h-5 w-5 text-pink-600" />
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardContent className="p-5 flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-[#6E655F]">
                    Active Automations &amp; DMs
                  </p>
                  <p className="text-2xl font-bold font-mono-num mt-1">
                    {overview.platform.activeAutomations.toLocaleString()} active
                  </p>
                  <p className="text-[11px] text-[#6E655F] mt-1">
                    DMs: <strong>{overview.platform.totalDmsSent}</strong> · Clicks:{" "}
                    <strong>{overview.platform.totalTrackedClicks}</strong> · Comm:{" "}
                    <strong>{overview.platform.totalCommissions}</strong>
                  </p>
                </div>
                <Zap className="h-5 w-5 text-[#F77737]" />
              </CardContent>
            </Card>
          </div>
        )}

        {/* Daily Trend */}
        {overview && overview.dailySeries.length > 0 && (
          <Card className="bg-white border-[#E6DFD8]">
            <CardHeader>
              <CardTitle className="text-sm">
                Daily Activity Trend ({overview.range})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-1 h-32 overflow-x-auto pb-2">
                {overview.dailySeries.slice(-30).map((d) => {
                  const pct = Math.max(4, Math.round((d.visits / maxDailyVisits) * 100));
                  return (
                    <div
                      key={d.date}
                      title={`${d.date}: ${d.visits} visits (${d.uniqueVisitors} unique), ${d.signups} signups, ${d.logins} logins`}
                      className="flex-1 min-w-[10px] flex flex-col items-center gap-1 group"
                    >
                      <div className="w-full flex items-end justify-center h-24">
                        <div
                          style={{ height: `${pct}%` }}
                          className="w-full max-w-[18px] rounded-t bg-[#E1306C]/80 group-hover:bg-[#E1306C] transition-colors"
                        />
                      </div>
                      <span className="text-[9px] font-mono text-[#6E655F] hidden md:block">
                        {d.date.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#6E655F] mt-1">
                Hover bars for exact daily Visits, Unique Visitors, Signups, and Logins.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Traffic Breakdown */}
        {traffic && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card className="bg-white border-[#E6DFD8]">
              <CardHeader>
                <CardTitle className="text-sm">Top Pages</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {traffic.topPages.length === 0 ? (
                  <p className="text-[#6E655F]">No page visits recorded yet.</p>
                ) : (
                  traffic.topPages.map((p) => (
                    <div
                      key={p.path}
                      className="flex items-center justify-between py-1.5 border-b border-[#E6DFD8]/60 last:border-0"
                    >
                      <span className="font-mono truncate max-w-[180px]" title={p.path}>
                        {p.path}
                      </span>
                      <span className="font-mono-num text-[#6E655F]">
                        <strong className="text-[#161413]">{p.views}</strong> ({p.uniqueVisitors} uniq)
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardHeader>
                <CardTitle className="text-sm">Top Referrers</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {traffic.topReferrers.length === 0 ? (
                  <p className="text-[#6E655F]">No referrers recorded yet.</p>
                ) : (
                  traffic.topReferrers.map((r) => (
                    <div
                      key={r.referrer}
                      className="flex items-center justify-between py-1.5 border-b border-[#E6DFD8]/60 last:border-0"
                    >
                      <span className="truncate max-w-[200px]" title={r.referrer}>
                        {r.referrer}
                      </span>
                      <strong className="font-mono-num">{r.visits}</strong>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="bg-white border-[#E6DFD8]">
              <CardHeader>
                <CardTitle className="text-sm">Device Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {traffic.deviceBreakdown.map((d) => {
                  const pct = Math.round((d.count / totalDevices) * 100);
                  return (
                    <div key={d.deviceType} className="space-y-1">
                      <div className="flex justify-between">
                        <span className="font-semibold">{d.deviceType}</span>
                        <span className="font-mono-num text-[#6E655F]">
                          {d.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#F7F1EC] overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full bg-[#161413] rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        )}

        {/* User Directory */}
        <Card className="bg-white border-[#E6DFD8]">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-sm">
              User Directory ({usersData?.pagination.total ?? 0})
            </CardTitle>
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-[#6E655F] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by email..."
                className="w-full rounded-xl border border-[#E6DFD8] bg-[#FAF8F5] pl-8 pr-3 py-1.5 text-xs focus:border-[#E1306C] focus:outline-none"
              />
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#E6DFD8] text-[#6E655F]">
                  <th className="py-2 pr-4 font-semibold">Email</th>
                  <th className="py-2 px-3 font-semibold">Signed Up</th>
                  <th className="py-2 px-3 font-semibold">Last Login</th>
                  <th className="py-2 px-3 font-semibold">Logins</th>
                  <th className="py-2 px-3 font-semibold">IG / FB</th>
                  <th className="py-2 pl-3 font-semibold">Automations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DFD8]/60">
                {usersData?.items.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4 font-medium">{u.email}</td>
                    <td className="py-2.5 px-3 text-[#6E655F]">
                      {formatDate(u.createdAt)}
                    </td>
                    <td className="py-2.5 px-3 text-[#6E655F]">
                      {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num">{u.loginCount}</td>
                    <td className="py-2.5 px-3 font-mono-num">
                      {u.instagramAccountsCount} / {u.facebookPagesCount}
                    </td>
                    <td className="py-2.5 pl-3 font-mono-num">{u.automationsCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {usersData && usersData.pagination.totalPages > 1 && (
              <div className="flex items-center justify-end gap-2 mt-4">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-[#6E655F]">
                  Page {page} of {usersData.pagination.totalPages}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= usersData.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Logins */}
        <Card className="bg-white border-[#E6DFD8]">
          <CardHeader>
            <CardTitle className="text-sm">Recent Login Activity</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#E6DFD8] text-[#6E655F]">
                  <th className="py-2 pr-4 font-semibold">Email</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold">IP</th>
                  <th className="py-2 px-3 font-semibold">Reason / Agent</th>
                  <th className="py-2 pl-3 font-semibold">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DFD8]/60">
                {logins.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 text-[#6E655F]">
                      No login events recorded yet.
                    </td>
                  </tr>
                ) : (
                  logins.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-4 font-medium">{l.email}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 text-[10px] font-semibold rounded-full border ${
                            l.success
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-red-50 text-red-700 border-red-200"
                          }`}
                        >
                          {l.success ? "Success" : "Failed"}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[#6E655F]">
                        {l.ipAddress || "—"}
                      </td>
                      <td className="py-2 px-3 text-[#6E655F] truncate max-w-[260px]">
                        {l.failureReason || l.userAgent || "—"}
                      </td>
                      <td className="py-2 pl-3 text-[#6E655F]">
                        {formatDateTime(l.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
