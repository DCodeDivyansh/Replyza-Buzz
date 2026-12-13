import { describe, expect, it, vi } from "vitest";
import { startFacebookOAuthController } from "../../apps/api/src/controllers/facebook-account.controller";
import { formatDisplayPrice } from "../../apps/web/src/components/products/product-card";

describe("Codebase Audit Fixes", () => {
  it("startFacebookOAuthController returns both url and authUrl in data", async () => {
    const req = {
      user: { id: "user-123", email: "test@example.com" },
      headers: {},
    } as unknown as Parameters<typeof startFacebookOAuthController>[0];

    let statusCode = 0;
    let payload: { success: boolean; data?: { url?: string; authUrl?: string } } | null = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: typeof payload) {
        payload = body;
        return this;
      },
    } as unknown as Parameters<typeof startFacebookOAuthController>[1];

    const next = vi.fn();

    await startFacebookOAuthController(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(statusCode).toBe(200);
    expect(payload?.success).toBe(true);
    expect(payload?.data?.url).toBeTruthy();
    expect(payload?.data?.authUrl).toBe(payload?.data?.url);
    expect(payload?.data?.url).toContain("/dialog/oauth?");
    expect(payload?.data?.url).toContain("pages_messaging");
  });

  it("formatDisplayPrice prepends ₹ for numeric strings and preserves existing symbols", () => {
    expect(formatDisplayPrice("499")).toBe("₹499");
    expect(formatDisplayPrice(" 1,499 ")).toBe("₹1,499");
    expect(formatDisplayPrice("₹999")).toBe("₹999");
    expect(formatDisplayPrice("$29.99")).toBe("$29.99");
    expect(formatDisplayPrice("   ")).toBeNull();
    expect(formatDisplayPrice(null)).toBeNull();
    expect(formatDisplayPrice(undefined)).toBeNull();
  });
});
