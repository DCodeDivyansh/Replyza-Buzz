import { describe, expect, it } from "vitest";
import { hasRolePermission } from "../../apps/api/src/middleware/rbac.middleware";
import {
  hasApiKeyScope,
  hashApiKey,
} from "../../apps/api/src/middleware/api-key.middleware";
import { generateRawApiKey } from "../../apps/api/src/services/api-key.service";
import {
  signOutboundWebhookPayload,
  verifyOutboundWebhookSignature,
} from "../../apps/api/src/services/webhook-outbound.service";
import { assertSafeExternalUrl } from "../../apps/api/src/services/product.service";
import {
  formatAuditLogsCsv,
  sanitizeAuditMetadata,
} from "../../apps/api/src/services/audit.service";

describe("Phase 5 — RBAC Permission Matrix", () => {
  it("grants OWNER full permissions", () => {
    expect(hasRolePermission("OWNER", "settings:team")).toBe(true);
    expect(hasRolePermission("OWNER", "integrations:manage")).toBe(true);
    expect(hasRolePermission("OWNER", "products:write_links")).toBe(true);
    expect(hasRolePermission("OWNER", "automations:publish")).toBe(true);
  });

  it("allows ADMIN to manage automations & links but not team/integrations", () => {
    expect(hasRolePermission("ADMIN", "automations:publish")).toBe(true);
    expect(hasRolePermission("ADMIN", "products:write_links")).toBe(true);
    expect(hasRolePermission("ADMIN", "audit:read")).toBe(true);
    expect(hasRolePermission("ADMIN", "settings:team")).toBe(false);
    expect(hasRolePermission("ADMIN", "integrations:manage")).toBe(false);
  });

  it("allows HELPER to draft & review comments but denies link edits & team/webhooks", () => {
    expect(hasRolePermission("HELPER", "automations:draft")).toBe(true);
    expect(hasRolePermission("HELPER", "templates:use")).toBe(true);
    expect(hasRolePermission("HELPER", "comments:review")).toBe(true);
    expect(hasRolePermission("HELPER", "products:write_links")).toBe(false);
    expect(hasRolePermission("HELPER", "automations:publish")).toBe(false);
    expect(hasRolePermission("HELPER", "settings:team")).toBe(false);
    expect(hasRolePermission("HELPER", "integrations:manage")).toBe(false);
  });

  it("keeps VIEWER strictly read-only", () => {
    expect(hasRolePermission("VIEWER", "workspace:read")).toBe(true);
    expect(hasRolePermission("VIEWER", "products:read")).toBe(true);
    expect(hasRolePermission("VIEWER", "automations:draft")).toBe(false);
    expect(hasRolePermission("VIEWER", "comments:review")).toBe(false);
  });
});

describe("Phase 5 — API Key Generation, Hashing & Scopes", () => {
  it("generates rz_live_ keys, hashes deterministically with SHA-256, and checks scopes", () => {
    const { rawKey, keyPrefix, keyHash } = generateRawApiKey();
    expect(rawKey.startsWith("rz_live_")).toBe(true);
    expect(keyPrefix).toBe(rawKey.slice(0, 12));
    expect(keyHash).toBe(hashApiKey(rawKey));
    expect(keyHash).toHaveLength(64);

    expect(hasApiKeyScope(["read:analytics", "read:products"], "read:products")).toBe(true);
    expect(hasApiKeyScope(["read:analytics"], "read:commissions")).toBe(false);
  });
});

describe("Phase 5 — Outbound Webhook Signatures & SSRF Guard", () => {
  it("signs and verifies HMAC-SHA256 webhook payloads", () => {
    const payload = JSON.stringify({ event: "link.clicked", data: { clicks: 1 } });
    const secret = "whsec_test_secret_123456";
    const sig = signOutboundWebhookPayload(payload, secret);

    expect(verifyOutboundWebhookSignature(payload, secret, sig)).toBe(true);
    expect(verifyOutboundWebhookSignature(payload, "wrong_secret", sig)).toBe(false);
    expect(verifyOutboundWebhookSignature(payload + " ", secret, sig)).toBe(false);
  });

  it("blocks localhost and private IPs via SSRF guard", async () => {
    await expect(assertSafeExternalUrl("http://127.0.0.1:4000/hook")).rejects.toThrow();
    await expect(assertSafeExternalUrl("http://localhost:3000/hook")).rejects.toThrow();
  });
});

describe("Phase 5 — Audit Log Sanitization & CSV Formatting", () => {
  it("redacts sensitive metadata fields and formats CSV cleanly", () => {
    const clean = sanitizeAuditMetadata({
      name: "Test Webhook",
      signingSecret: "whsec_123",
      accessToken: "tok_abc",
      nested: { apiKey: "rz_live_xyz", status: "ACTIVE" },
    });

    expect(clean?.name).toBe("Test Webhook");
    expect(clean?.signingSecret).toBe("[REDACTED]");
    expect(clean?.accessToken).toBe("[REDACTED]");
    expect((clean?.nested as Record<string, unknown>)?.apiKey).toBe("[REDACTED]");
    expect((clean?.nested as Record<string, unknown>)?.status).toBe("ACTIVE");

    const csv = formatAuditLogsCsv([
      {
        id: "audit-1",
        createdAt: new Date("2026-12-13T10:00:00.000Z"),
        actorUserId: "user-1",
        actorRole: "OWNER",
        action: "PRODUCT_LINK_SWAPPED",
        entityType: "AffiliateProduct",
        entityId: "prod-1",
        ipAddress: "203.0.113.10",
      },
    ]);
    expect(csv).toContain("ID,Timestamp,Actor User ID,Role,Action,Entity Type,Entity ID,IP Address");
    expect(csv).toContain("PRODUCT_LINK_SWAPPED");
  });
});
