import { describe, expect, it } from "vitest";
import {
  isSuperAdminEmail,
  parseSuperAdminEmails,
} from "../../apps/api/src/middleware/super-admin.middleware";
import {
  detectDeviceType,
  isBotUserAgent,
} from "../../apps/api/src/controllers/telemetry.controller";
import {
  aggregateTopPages,
  buildDailyTimeSeries,
} from "../../apps/api/src/services/admin.service";

describe("Super-Admin Authorization Helpers", () => {
  it("parses comma-separated SUPER_ADMIN_EMAILS case-insensitively", () => {
    const allowed = parseSuperAdminEmails(" Founder@Replyza.buzz , ops@replyza.buzz , ");
    expect(allowed.has("founder@replyza.buzz")).toBe(true);
    expect(allowed.has("ops@replyza.buzz")).toBe(true);
    expect(allowed.size).toBe(2);
  });

  it("grants access only to listed super-admin emails", () => {
    const raw = "Founder@Replyza.buzz, admin@replyza.buzz";
    expect(isSuperAdminEmail("founder@replyza.buzz", raw)).toBe(true);
    expect(isSuperAdminEmail(" ADMIN@REPLYZA.BUZZ ", raw)).toBe(true);
    expect(isSuperAdminEmail("creator@example.com", raw)).toBe(false);
    expect(isSuperAdminEmail(null, raw)).toBe(false);
    expect(isSuperAdminEmail("founder@replyza.buzz", "")).toBe(false);
  });
});

describe("Site Visit Telemetry Helpers", () => {
  it("filters obvious bots and crawlers", () => {
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isBotUserAgent("facebookexternalhit/1.1")).toBe(true);
    expect(isBotUserAgent("curl/8.4.0")).toBe(true);
    expect(
      isBotUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15")
    ).toBe(false);
  });

  it("classifies MOBILE, TABLET, DESKTOP, and OTHER device types", () => {
    expect(
      detectDeviceType("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148")
    ).toBe("MOBILE");
    expect(
      detectDeviceType("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15")
    ).toBe("TABLET");
    expect(
      detectDeviceType("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
    ).toBe("DESKTOP");
    expect(detectDeviceType(null)).toBe("OTHER");
  });
});

describe("Admin Insights Aggregation Helpers", () => {
  it("builds chronological daily time series for visits, unique visitors, signups, and logins", () => {
    const now = new Date("2026-12-13T12:00:00Z");
    const series = buildDailyTimeSeries(
      3,
      [
        { visitorId: "v1", createdAt: new Date("2026-12-12T10:00:00Z") },
        { visitorId: "v1", createdAt: new Date("2026-12-12T11:00:00Z") },
        { visitorId: "v2", createdAt: new Date("2026-12-13T08:00:00Z") },
      ],
      [{ createdAt: new Date("2026-12-13T09:00:00Z") }],
      [
        { createdAt: new Date("2026-12-13T09:05:00Z"), success: true },
        { createdAt: new Date("2026-12-13T09:06:00Z"), success: false },
      ],
      now
    );

    expect(series).toEqual([
      { date: "2026-12-11", visits: 0, uniqueVisitors: 0, signups: 0, logins: 0 },
      { date: "2026-12-12", visits: 2, uniqueVisitors: 1, signups: 0, logins: 0 },
      { date: "2026-12-13", visits: 1, uniqueVisitors: 1, signups: 1, logins: 1 },
    ]);
  });

  it("aggregates top pages sorted by views with unique visitor counts", () => {
    const top = aggregateTopPages([
      { path: "/", visitorId: "v1" },
      { path: "/", visitorId: "v1" },
      { path: "/", visitorId: "v2" },
      { path: "/login", visitorId: "v2" },
    ]);

    expect(top).toEqual([
      { path: "/", views: 3, uniqueVisitors: 2 },
      { path: "/login", views: 1, uniqueVisitors: 1 },
    ]);
  });
});
