import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@replyza/database";
import {
  getAnalyticsOverview,
  parseAnalyticsRange,
} from "../../apps/api/src/services/analytics.service";
import {
  generateAccessToken,
  verifyAccessToken,
} from "../../apps/api/src/utils/jwt";

describe("QA Report P2 Fixes", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Analytics Date-Range Filtering & Overview Aggregation", () => {
    it("computes distinct since timestamps for 7d, 30d, and 90d ranges", () => {
      const r7 = parseAnalyticsRange("7d");
      const r30 = parseAnalyticsRange("30d");
      const r90 = parseAnalyticsRange("90d");

      expect(r7.range).toBe("7d");
      expect(r30.range).toBe("30d");
      expect(r90.range).toBe("90d");
      expect(r7.since.getTime()).toBeGreaterThan(r30.since.getTime());
      expect(r30.since.getTime()).toBeGreaterThan(r90.since.getTime());
    });

    it("passes range gte filter and aggregates DMs, delivered, read, and clicks", async () => {
      vi.spyOn(prisma.instagramAccount, "findMany").mockResolvedValue([
        { id: "ig_1" },
      ] as never);
      vi.spyOn(prisma.facebookPage, "findMany").mockResolvedValue([] as never);
      vi.spyOn(prisma.webhookEvent, "count").mockResolvedValue(12);
      const execCountSpy = vi
        .spyOn(prisma.automationExecution, "count")
        .mockResolvedValueOnce(10) // dmsSent
        .mockResolvedValueOnce(8) // dmsDelivered
        .mockResolvedValueOnce(6); // dmsRead
      vi.spyOn(prisma.linkClick, "count").mockResolvedValue(3);
      vi.spyOn(prisma.pendingFollowUnlock, "count")
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(2);
      vi.spyOn(prisma.automationExecution, "groupBy").mockResolvedValue([
        { triggerSurface: "POST_REEL_COMMENT", _count: { _all: 10 } },
        { triggerSurface: "POST_REEL_COMMENT", _count: { _all: 10 } },
      ] as never);

      const overview = await getAnalyticsOverview("user_1", "7d");

      expect(overview.range).toBe("7d");
      expect(overview.dmsSent).toBe(10);
      expect(overview.dmsDelivered).toBe(8);
      expect(overview.dmsRead).toBe(6);
      expect(overview.linkClicks).toBe(3);
      expect(overview.ctrPct).toBe(30);
      expect(execCountSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({
                deliveryActions: expect.anything(),
              }),
            ]),
          }),
        })
      );
    });
  });

  describe("JWT Access Token Verification", () => {
    it("issues and verifies valid access tokens and rejects tampered tokens", () => {
      const token = generateAccessToken("user_123", "fam_456");
      const decoded = verifyAccessToken(token);
      expect(decoded.userId).toBe("user_123");
      expect(decoded.familyId).toBe("fam_456");

      expect(() => verifyAccessToken(`${token}tampered`)).toThrow();
    });
  });
});
