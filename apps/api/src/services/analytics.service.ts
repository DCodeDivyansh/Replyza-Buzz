import crypto from "node:crypto";
import { prisma } from "@replyza/database";
import { dispatchOutboundWebhookEvent } from "./webhook-outbound.service";

export type AnalyticsRange = "7d" | "30d" | "90d";

export function parseAnalyticsRange(raw?: string): { range: AnalyticsRange; since: Date } {
  const range: AnalyticsRange =
    raw === "7d" || raw === "90d" ? raw : "30d";
  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return { range, since };
}

export function generateShortCode(): string {
  return crypto.randomBytes(5).toString("base64url");
}

export async function recordTrackedClick(
  shortCode: string,
  userAgent?: string,
  referer?: string
): Promise<string | null> {
  const link = await prisma.trackedLink.findUnique({
    where: { shortCode },
    select: {
      id: true,
      productId: true,
      automationId: true,
      abVariant: true,
      destinationUrl: true,
      automation: {
        select: {
          instagramAccount: {
            select: { userId: true },
          },
          facebookPage: {
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!link) return null;

  // Fire-and-forget click logging + outbound webhook dispatch
  void prisma.linkClick
    .create({
      data: {
        trackedLinkId: link.id,
        productId: link.productId,
        automationId: link.automationId,
        abVariant: link.abVariant,
        userAgent: userAgent ? userAgent.slice(0, 300) : null,
        referer: referer ? referer.slice(0, 500) : null,
      },
    })
    .then(() => {
      const ownerId =
        link.automation.instagramAccount?.userId ??
        link.automation.facebookPage?.userId;
      if (!ownerId) return;
      return dispatchOutboundWebhookEvent(ownerId, "link.clicked", {
        shortCode,
        productId: link.productId,
        automationId: link.automationId,
        abVariant: link.abVariant,
        destinationUrl: link.destinationUrl,
      });
    })
    .catch(() => {});

  return link.destinationUrl;
}

export async function getAnalyticsOverview(userId: string, rangeRaw?: string) {
  const { range, since } = parseAnalyticsRange(rangeRaw);

  const [igAccounts, fbPages] = await Promise.all([
    prisma.instagramAccount.findMany({
      where: { userId },
      select: { id: true },
    }),
    prisma.facebookPage.findMany({
      where: { userId },
      select: { id: true },
    }),
  ]);

  const accountIds = igAccounts.map((a) => a.id);
  const facebookPageIds = fbPages.map((p) => p.id);

  if (accountIds.length === 0 && facebookPageIds.length === 0) {
    return {
      range,
      commentsReceived: 0,
      dmsSent: 0,
      dmsDelivered: 0,
      dmsRead: 0,
      linkClicks: 0,
      ctrPct: 0,
      pendingFollowUnlocks: 0,
      autoUnlockedFollows: 0,
      surfaceBreakdown: [],
      platformBreakdown: [],
    };
  }

  const channelOr = [
    ...(accountIds.length > 0 ? [{ instagramAccountId: { in: accountIds } }] : []),
    ...(facebookPageIds.length > 0 ? [{ facebookPageId: { in: facebookPageIds } }] : []),
  ];

  const [
    commentsReceived,
    dmsSent,
    dmsDelivered,
    dmsRead,
    linkClicks,
    pendingFollowUnlocks,
    autoUnlockedFollows,
    surfaceGroups,
    platformGroups,
  ] =
    await Promise.all([
      prisma.webhookEvent.count({
        where: {
          OR: channelOr,
          receivedAt: { gte: since },
        },
      }),
      prisma.automationExecution.count({
        where: {
          automation: { OR: channelOr },
          createdAt: { gte: since },
          OR: [
            { dmSentAt: { not: null } },
            { privateReplyStatus: "SUCCESS" },
            {
              deliveryActions: {
                some: {
                  actionType: { in: ["HOOK_DM", "LINK_DM"] },
                  status: "SENT",
                },
              },
            },
          ],
        },
      }),
      prisma.automationExecution.count({
        where: {
          automation: { OR: channelOr },
          createdAt: { gte: since },
          dmDeliveredAt: { not: null },
        },
      }),
      prisma.automationExecution.count({
        where: {
          automation: { OR: channelOr },
          createdAt: { gte: since },
          dmReadAt: { not: null },
        },
      }),
      prisma.linkClick.count({
        where: {
          trackedLink: {
            automation: { OR: channelOr },
          },
          clickedAt: { gte: since },
        },
      }),
      accountIds.length > 0
        ? prisma.pendingFollowUnlock.count({
            where: {
              instagramAccountId: { in: accountIds },
              status: "PENDING",
            },
          })
        : Promise.resolve(0),
      accountIds.length > 0
        ? prisma.pendingFollowUnlock.count({
            where: {
              instagramAccountId: { in: accountIds },
              status: "UNLOCKED",
              unlockedAt: { gte: since },
            },
          })
        : Promise.resolve(0),
      prisma.automationExecution.groupBy({
        by: ["triggerSurface"],
        where: {
          automation: { OR: channelOr },
          createdAt: { gte: since },
        },
        _count: { _all: true },
      }),
      prisma.automationExecution.groupBy({
        by: ["platform"],
        where: {
          automation: { OR: channelOr },
          createdAt: { gte: since },
        },
        _count: { _all: true },
      }),
    ]);

  const ctrPct =
    dmsSent > 0 ? Math.round((linkClicks / dmsSent) * 1000) / 10 : 0;

  return {
    range,
    commentsReceived,
    dmsSent,
    dmsDelivered,
    dmsRead,
    linkClicks,
    ctrPct,
    pendingFollowUnlocks,
    autoUnlockedFollows,
    surfaceBreakdown: surfaceGroups.map((g) => ({
      surface: g.triggerSurface,
      count: g._count._all,
    })),
    platformBreakdown: platformGroups.map((g) => ({
      platform: g.platform,
      count: g._count._all,
    })),
  };
}

export async function getAnalyticsRankings(userId: string, rangeRaw?: string) {
  const { range, since } = parseAnalyticsRange(rangeRaw);

  const automations = await prisma.automation.findMany({
    where: {
      OR: [{ instagramAccount: { userId } }, { facebookPage: { userId } }],
    },
    select: {
      id: true,
      name: true,
      mediaId: true,
      mediaPermalink: true,
      boundThumbnailUrl: true,
    },
  });

  const automationIds = automations.map((a) => a.id);
  if (automationIds.length === 0) {
    return {
      range,
      topPosts: [],
      topProducts: [],
      bestHours: [],
      bestDays: [],
    };
  }

  const [executions, clicks, products] = await Promise.all([
    prisma.automationExecution.findMany({
      where: {
        automationId: { in: automationIds },
        createdAt: { gte: since },
      },
      select: {
        automationId: true,
        privateReplyStatus: true,
        dmSentAt: true,
        createdAt: true,
      },
    }),
    prisma.linkClick.findMany({
      where: {
        automationId: { in: automationIds },
        clickedAt: { gte: since },
      },
      select: {
        automationId: true,
        productId: true,
        clickedAt: true,
      },
    }),
    prisma.affiliateProduct.findMany({
      where: { userId },
      select: { id: true, name: true, price: true, affiliateNetwork: true },
    }),
  ]);

  const postStats = new Map<
    string,
    { comments: number; dmsSent: number; clicks: number }
  >();
  for (const a of automations) {
    postStats.set(a.id, { comments: 0, dmsSent: 0, clicks: 0 });
  }

  const hourBuckets = new Array<number>(24).fill(0);
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayBuckets = new Array<number>(7).fill(0);

  for (const ex of executions) {
    const stat = postStats.get(ex.automationId);
    if (stat) {
      stat.comments++;
      if (ex.dmSentAt || ex.privateReplyStatus === "SUCCESS") {
        stat.dmsSent++;
      }
    }
    hourBuckets[ex.createdAt.getUTCHours()]++;
    dayBuckets[ex.createdAt.getUTCDay()]++;
  }

  const productClickCounts = new Map<string, number>();
  for (const click of clicks) {
    const stat = postStats.get(click.automationId);
    if (stat) stat.clicks++;
    if (click.productId) {
      productClickCounts.set(
        click.productId,
        (productClickCounts.get(click.productId) ?? 0) + 1
      );
    }
  }

  const topPosts = automations
    .map((a) => {
      const s = postStats.get(a.id) ?? { comments: 0, dmsSent: 0, clicks: 0 };
      return {
        automationId: a.id,
        name: a.name,
        mediaId: a.mediaId,
        mediaPermalink: a.mediaPermalink,
        comments: s.comments,
        dmsSent: s.dmsSent,
        clicks: s.clicks,
        ctrPct: s.dmsSent > 0 ? Math.round((s.clicks / s.dmsSent) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.clicks - a.clicks || b.dmsSent - a.dmsSent)
    .slice(0, 10);

  const topProducts = products
    .map((p) => ({
      productId: p.id,
      name: p.name,
      price: p.price,
      affiliateNetwork: p.affiliateNetwork,
      clicks: productClickCounts.get(p.id) ?? 0,
    }))
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 10);

  const bestHours = hourBuckets
    .map((count, hourUtc) => ({ hourUtc, count }))
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const bestDays = dayBuckets
    .map((count, idx) => ({ day: dayNames[idx], count }))
    .sort((a, b) => b.count - a.count);

  return {
    range,
    topPosts,
    topProducts,
    bestHours,
    bestDays,
  };
}

export async function exportAnalyticsCsv(userId: string, rangeRaw?: string): Promise<string> {
  const rankings = await getAnalyticsRankings(userId, rangeRaw);
  const lines: string[] = [
    "Type,Name,Comments,DMs Sent,Clicks,CTR %",
  ];

  for (const post of rankings.topPosts) {
    lines.push(
      `Post,"${post.name.replace(/"/g, '""')}",${post.comments},${post.dmsSent},${post.clicks},${post.ctrPct}`
    );
  }
  for (const prod of rankings.topProducts) {
    lines.push(
      `Product,"${prod.name.replace(/"/g, '""')}",0,0,${prod.clicks},0`
    );
  }

  return lines.join("\n");
}
