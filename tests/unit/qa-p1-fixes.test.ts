import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@replyza/database";
import { verifyProductLink } from "../../apps/api/src/services/link-health.service";
import {
  createAutomation,
  updateAutomationStatus,
} from "../../apps/api/src/services/automation.service";
import { recordAuditLog } from "../../apps/api/src/services/audit.service";

describe("QA Report P1 Fixes", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe("1. Link-Health Preflight False Positives", () => {
    it("passes 200 OK reachable URLs cleanly", async () => {
      global.fetch = vi.fn().mockResolvedValue(
        new Response("", { status: 200 })
      );

      const res = await verifyProductLink("https://example.com/");
      expect(res.httpStatus).toBe(200);
      expect(res.linkStatus).toBe("DIRECT_NO_COMMISSION");
      expect(res.lastCheckError).toBeNull();
    });

    it("falls back from HEAD to GET on 403/405 and succeeds when GET returns 200", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("", { status: 403 }))
        .mockResolvedValueOnce(new Response("<html>ok</html>", { status: 200 }));
      global.fetch = fetchMock;

      const res = await verifyProductLink("https://linksredirect.com/?pub_id=1&url=https%3A%2F%2Fexample.com");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("HEAD");
      expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("GET");
      expect(res.linkStatus).toBe("HEALTHY");
      expect(res.httpStatus).toBe(200);
    });

    it("downgrades persistent HTTP 403 bot blocks to non-blocking warning instead of BROKEN", async () => {
      global.fetch = vi.fn().mockResolvedValue(
        new Response("Forbidden", { status: 403 })
      );

      const res = await verifyProductLink("https://www.amazon.in/dp/B001?tag=test-21");
      expect(res.httpStatus).toBe(403);
      expect(res.linkStatus).toBe("HEALTHY");
      expect(res.lastCheckError).toBe("Site blocked automated check — HTTP 403");
    });

    it("still marks 404 responses as BROKEN", async () => {
      global.fetch = vi.fn().mockResolvedValue(
        new Response("Not Found", { status: 404 })
      );

      const res = await verifyProductLink("https://example.com/missing");
      expect(res.httpStatus).toBe(404);
      expect(res.linkStatus).toBe("BROKEN");
      expect(res.lastCheckError).toBe("HTTP 404");
    });
  });

  describe("2. Save Draft Allowed on Duplicate Post", () => {
    it("allows creating a DRAFT automation on a post that already has an ACTIVE automation, while blocking duplicate activation", async () => {
      const igAccountFindFirst = vi
        .spyOn(prisma.instagramAccount, "findFirst")
        .mockResolvedValue({ id: "ig_1" } as never);
      const createMock = vi
        .spyOn(prisma.automation, "create")
        .mockResolvedValue({
          id: "draft_2",
          status: "DRAFT",
          mediaId: "media_123",
          products: [],
        } as never);

      const draft = await createAutomation("user_1", {
        platform: "INSTAGRAM",
        instagramAccountId: "ig_1",
        name: "Second Draft",
        targetMode: "SPECIFIC_POST",
        mediaId: "media_123",
        triggerType: "KEYWORD",
        keywords: ["link"],
        publicReplyEnabled: true,
        publicReplyText: "Check DM",
        dmMessageText: "Here is your link",
      });

      expect(igAccountFindFirst).toHaveBeenCalled();
      expect(createMock).toHaveBeenCalled();
      expect(draft.status).toBe("DRAFT");

      // Activating a duplicate specific-post automation must throw 409
      vi.spyOn(prisma.automation, "findFirst")
        .mockResolvedValueOnce({
          id: "draft_2",
          platform: "INSTAGRAM",
          instagramAccountId: "ig_1",
          facebookPageId: null,
          targetMode: "SPECIFIC_POST",
          mediaId: "media_123",
          scheduledActivateAt: null,
          bindingWindowEndAt: null,
          products: [],
          alerts: [],
        } as never)
        .mockResolvedValueOnce({ id: "active_1" } as never);

      await expect(
        updateAutomationStatus("user_1", "draft_2", "ACTIVE")
      ).rejects.toThrow("An active automation already exists for this post");
    });
  });

  describe("4. Audit Log Recording", () => {
    it("records sanitized audit log entries via prisma.auditLog.create", () => {
      const createSpy = vi
        .spyOn(prisma.auditLog, "create")
        .mockResolvedValue({ id: "audit_1" } as never);

      recordAuditLog({
        workspaceOwnerId: "owner_1",
        actorUserId: "actor_1",
        actorRole: "OWNER",
        action: "AUTOMATION_UPDATED",
        entityType: "Automation",
        entityId: "auto_1",
        metadata: { name: "Glow Reel", accessToken: "secret_123" },
        ipAddress: "127.0.0.1",
      });

      expect(createSpy).toHaveBeenCalledWith({
        data: expect.objectContaining({
          workspaceOwnerId: "owner_1",
          actorUserId: "actor_1",
          actorRole: "OWNER",
          action: "AUTOMATION_UPDATED",
          entityType: "Automation",
          entityId: "auto_1",
          metadata: { name: "Glow Reel", accessToken: "[REDACTED]" },
          ipAddress: "127.0.0.1",
        }),
      });
    });
  });
});
