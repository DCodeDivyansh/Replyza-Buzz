import { prisma, type DeviceType } from "@replyza/database";

export type AdminRange = "7d" | "30d" | "90d";

export function parseAdminRange(raw?: string): {
  range: AdminRange;
  days: number;
  since: Date;
} {
  const range: AdminRange = raw === "7d" || raw === "90d" ? raw : "30d";
  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return { range, days, since };
}

export interface DailySeriesPoint {
  date: string;
  visits: number;
  uniqueVisitors: number;
  signups: number;
  logins: number;
}

export function buildDailyTimeSeries(
  days: number,
  visits: Array<{ visitorId: string; createdAt: Date }>,
  users: Array<{ createdAt: Date }>,
  logins: Array<{ createdAt: Date; success: boolean }>,
  now: Date = new Date()
): DailySeriesPoint[] {
  const buckets = new Map<
    string,
    { visits: number; visitors: Set<string>; signups: number; logins: number }
  >();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, {
      visits: 0,
      visitors: new Set<string>(),
      signups: 0,
      logins: 0,
    });
  }

  for (const v of visits) {
    const key = v.createdAt.toISOString().slice(0, 10);
    const b = buckets.get(key);
    if (b) {
      b.visits++;
      b.visitors.add(v.visitorId);
    }
  }

  for (const u of users) {
    const key = u.createdAt.toISOString().slice(0, 10);
    const b = buckets.get(key);
    if (b) {
      b.signups++;
    }
  }

  for (const l of logins) {
    if (!l.success) continue;
    const key = l.createdAt.toISOString().slice(0, 10);
    const b = buckets.get(key);
    if (b) {
      b.logins++;
    }
  }

  return Array.from(buckets.entries()).map(([date, b]) => ({
    date,
    visits: b.visits,
    uniqueVisitors: b.visitors.size,
    signups: b.signups,
    logins: b.logins,
  }));
}

export function aggregateTopPages(
  visits: Array<{ path: string; visitorId: string }>,
  limit = 10
): Array<{ path: string; views: number; uniqueVisitors: number }> {
  const map = new Map<string, { views: number; visitors: Set<string> }>();
  for (const v of visits) {
    const entry = map.get(v.path) ?? { views: 0, visitors: new Set<string>() };
    entry.views++;
    entry.visitors.add(v.visitorId);
    map.set(v.path, entry);
  }
  return Array.from(map.entries())
    .map(([path, entry]) => ({
      path,
      views: entry.views,
      uniqueVisitors: entry.visitors.size,
    }))
    .sort((a, b) => b.views - a.views)
    .slice(0, limit);
}

export function aggregateTopReferrers(
  visits: Array<{ referrer: string | null }>,
  limit = 10
): Array<{ referrer: string; visits: number }> {
  const map = new Map<string, number>();
  for (const v of visits) {
    const ref = v.referrer?.trim() || "Direct / None";
    map.set(ref, (map.get(ref) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([referrer, count]) => ({ referrer, visits: count }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, limit);
}

export async function getAdminOverview(rangeRaw?: string) {
  const { range, days, since } = parseAdminRange(rangeRaw);
  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const [
    visitsInRange,
    todayVisits,
    totalUsers,
    usersInRange,
    loginsInRange,
    dauCount,
    wauCount,
    connectedInstagramAccounts,
    connectedFacebookPages,
    activeAutomations,
    totalDmsSent,
    totalTrackedClicks,
    totalCommissions,
  ] = await Promise.all([
    prisma.siteVisit.findMany({
      where: { createdAt: { gte: since } },
      select: { visitorId: true, createdAt: true },
    }),
    prisma.siteVisit.findMany({
      where: { createdAt: { gte: startOfToday } },
      select: { visitorId: true },
    }),
    prisma.user.count(),
    prisma.user.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true },
    }),
    prisma.loginEvent.findMany({
      where: { createdAt: { gte: since } },
      select: { createdAt: true, success: true },
    }),
    prisma.user.count({
      where: { lastLoginAt: { gte: last24h } },
    }),
    prisma.user.count({
      where: { lastLoginAt: { gte: last7d } },
    }),
    prisma.instagramAccount.count({ where: { status: "ACTIVE" } }),
    prisma.facebookPage.count({ where: { isActive: true } }),
    prisma.automation.count({ where: { status: "ACTIVE" } }),
    prisma.automationExecution.count({
      where: {
        OR: [{ dmSentAt: { not: null } }, { privateReplyStatus: "SUCCESS" }],
      },
    }),
    prisma.linkClick.count(),
    prisma.commissionEntry.count(),
  ]);

  const uniqueVisitorSet = new Set(visitsInRange.map((v) => v.visitorId));
  const todayVisitorSet = new Set(todayVisits.map((v) => v.visitorId));
  const successfulLogins = loginsInRange.filter((l) => l.success).length;
  const failedLogins = loginsInRange.filter((l) => !l.success).length;

  return {
    range,
    traffic: {
      totalPageViews: visitsInRange.length,
      uniqueVisitors: uniqueVisitorSet.size,
      todayVisitors: todayVisitorSet.size,
    },
    users: {
      totalUsers,
      newSignups: usersInRange.length,
      totalLogins: successfulLogins,
      failedLogins,
      dau: dauCount,
      wau: wauCount,
    },
    platform: {
      connectedInstagramAccounts,
      connectedFacebookPages,
      activeAutomations,
      totalDmsSent,
      totalTrackedClicks,
      totalCommissions,
    },
    dailySeries: buildDailyTimeSeries(
      days,
      visitsInRange,
      usersInRange,
      loginsInRange,
      now
    ),
  };
}

export async function getAdminTraffic(rangeRaw?: string) {
  const { range, since } = parseAdminRange(rangeRaw);

  const visits = await prisma.siteVisit.findMany({
    where: { createdAt: { gte: since } },
    select: {
      path: true,
      visitorId: true,
      referrer: true,
      deviceType: true,
    },
  });

  const deviceCounts: Record<DeviceType, number> = {
    MOBILE: 0,
    DESKTOP: 0,
    TABLET: 0,
    OTHER: 0,
  };
  for (const v of visits) {
    deviceCounts[v.deviceType] = (deviceCounts[v.deviceType] ?? 0) + 1;
  }

  return {
    range,
    topPages: aggregateTopPages(visits, 12),
    topReferrers: aggregateTopReferrers(visits, 10),
    deviceBreakdown: (Object.entries(deviceCounts) as Array<[DeviceType, number]>).map(
      ([deviceType, count]) => ({ deviceType, count })
    ),
  };
}

export async function getAdminUsers(options: {
  search?: string;
  page?: number;
  limit?: number;
}) {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 25));
  const skip = (page - 1) * limit;
  const search = options.search?.trim();

  const where = search
    ? {
        email: { contains: search, mode: "insensitive" as const },
      }
    : {};

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        email: true,
        createdAt: true,
        lastLoginAt: true,
        loginCount: true,
        _count: {
          select: {
            instagramAccounts: true,
            facebookPages: true,
          },
        },
        instagramAccounts: {
          select: {
            _count: { select: { automations: true } },
          },
        },
        facebookPages: {
          select: {
            _count: { select: { automations: true } },
          },
        },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items: items.map((u) => {
      const igAutoCount = u.instagramAccounts.reduce(
        (sum, a) => sum + a._count.automations,
        0
      );
      const fbAutoCount = u.facebookPages.reduce(
        (sum, p) => sum + p._count.automations,
        0
      );
      return {
        id: u.id,
        email: u.email,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
        loginCount: u.loginCount,
        instagramAccountsCount: u._count.instagramAccounts,
        facebookPagesCount: u._count.facebookPages,
        automationsCount: igAutoCount + fbAutoCount,
      };
    }),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getAdminLogins(limitRaw?: number) {
  const limit = Math.min(100, Math.max(1, limitRaw ?? 50));
  return prisma.loginEvent.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      userId: true,
      email: true,
      ipAddress: true,
      userAgent: true,
      success: true,
      failureReason: true,
      createdAt: true,
    },
  });
}
