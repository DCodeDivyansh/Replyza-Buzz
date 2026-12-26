import { afterEach, describe, expect, it, vi } from "vitest";
import { env } from "../../apps/api/src/config/env";
import { buildInstagramOAuthUrl } from "../../apps/api/src/controllers/instagram-oauth.controller";
import {
  INSTAGRAM_WEBHOOK_SUBSCRIBED_FIELDS,
  MetaGraphService,
} from "../../apps/api/src/services/meta-graph.service";

describe("Meta Instagram Unified Login OAuth", () => {
  const originalUnifiedConfigId = env.META_UNIFIED_LOGIN_CONFIG_ID;

  afterEach(() => {
    env.META_UNIFIED_LOGIN_CONFIG_ID = originalUnifiedConfigId;
    vi.restoreAllMocks();
  });

  it("buildInstagramOAuthUrl builds Unified Login URL when META_UNIFIED_LOGIN_CONFIG_ID is set", () => {
    env.META_UNIFIED_LOGIN_CONFIG_ID = "unified_cfg_999";

    const url = new URL(buildInstagramOAuthUrl("state_abc"));

    expect(url.origin + url.pathname).toBe("https://www.facebook.com/dialog/oauth");
    expect(url.searchParams.get("client_id")).toBe(env.META_APP_ID);
    expect(url.searchParams.get("config_id")).toBe("unified_cfg_999");
    expect(url.searchParams.get("redirect_uri")).toBe(env.META_REDIRECT_URI);
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("state")).toBe("state_abc");
    expect(url.searchParams.get("prompt")).toBe("login");
    expect(url.searchParams.get("override_default_response_type")).toBeNull();
  });

  it("buildInstagramOAuthUrl falls back to legacy versioned URL when META_UNIFIED_LOGIN_CONFIG_ID is unset", () => {
    env.META_UNIFIED_LOGIN_CONFIG_ID = "";

    const url = new URL(buildInstagramOAuthUrl("state_xyz"));

    expect(url.origin + url.pathname).toBe(
      `https://www.facebook.com/${env.META_GRAPH_API_VERSION}/dialog/oauth`
    );
    expect(url.searchParams.get("config_id")).toBe(env.META_LOGIN_CONFIG_ID);
    expect(url.searchParams.get("override_default_response_type")).toBe("true");
    expect(url.searchParams.get("prompt")).toBeNull();
  });

  it("MetaGraphService uses unifiedClient (with redirect_uri and extended fields) when META_UNIFIED_LOGIN_CONFIG_ID is set", async () => {
    env.META_UNIFIED_LOGIN_CONFIG_ID = "unified_cfg_999";

    const legacyClient = { get: vi.fn() };
    const unifiedClient = {
      get: vi
        .fn()
        .mockResolvedValueOnce({ access_token: "suat_token_123" })
        .mockResolvedValueOnce({
          data: [{ id: "17841400001", username: "creator_ig", name: "Creator" }],
        }),
    };

    const service = new MetaGraphService(
      legacyClient as never,
      unifiedClient as never
    );

    const tokenRes = await service.exchangeCode("auth_code_1", env.META_REDIRECT_URI);
    expect(tokenRes.access_token).toBe("suat_token_123");
    expect(unifiedClient.get).toHaveBeenNthCalledWith(
      1,
      "oauth/access_token",
      {
        client_id: env.META_APP_ID,
        client_secret: env.META_APP_SECRET,
        code: "auth_code_1",
        redirect_uri: env.META_REDIRECT_URI,
      },
      ""
    );

    const accounts = await service.getAssignedAccounts("suat_token_123");
    expect(accounts).toHaveLength(1);
    expect(accounts[0].id).toBe("17841400001");
    expect(unifiedClient.get).toHaveBeenNthCalledWith(
      2,
      "me/assigned_instagram_accounts",
      {
        fields: "id,username,name,profile_picture_url,followers_count,media_count",
      },
      "suat_token_123"
    );
    expect(legacyClient.get).not.toHaveBeenCalled();
  });

  it("MetaGraphService falls back to legacyClient with redirect_uri when META_UNIFIED_LOGIN_CONFIG_ID is unset", async () => {
    env.META_UNIFIED_LOGIN_CONFIG_ID = "";

    const legacyClient = {
      get: vi
        .fn()
        .mockResolvedValueOnce({ access_token: "legacy_token", expires_in: 5184000 })
        .mockResolvedValueOnce({ data: [{ id: "17841400002", username: "legacy_ig" }] }),
    };
    const unifiedClient = { get: vi.fn() };

    const service = new MetaGraphService(
      legacyClient as never,
      unifiedClient as never
    );

    await service.exchangeCode("auth_code_2", env.META_REDIRECT_URI);
    expect(legacyClient.get).toHaveBeenNthCalledWith(
      1,
      "oauth/access_token",
      {
        client_id: env.META_APP_ID,
        client_secret: env.META_APP_SECRET,
        code: "auth_code_2",
        redirect_uri: env.META_REDIRECT_URI,
      },
      ""
    );

    await service.getAssignedAccounts("legacy_token");
    expect(legacyClient.get).toHaveBeenNthCalledWith(
      2,
      "me/assigned_instagram_accounts",
      { fields: "id,username" },
      "legacy_token"
    );
    expect(unifiedClient.get).not.toHaveBeenCalled();
  });

  it("MetaGraphService.subscribeWebhooks never sends 'feed' and only sends allowed Instagram webhook fields", async () => {
    const allowedInstagramFields = new Set([
      "comment_poll_response",
      "comments",
      "follow",
      "live_comments",
      "mentions",
      "message_edit",
      "message_reactions",
      "messages",
      "messaging_optins",
      "messaging_postbacks",
      "messaging_referral",
      "messaging_seen",
      "onboarding_welcome_message_series",
      "share_to_story",
      "standby",
      "story_insights",
      "story_poll_response",
    ]);

    const legacyClient = {
      get: vi.fn(),
      post: vi.fn().mockResolvedValue({ success: true }),
    };
    const unifiedClient = { get: vi.fn(), post: vi.fn() };

    const service = new MetaGraphService(
      legacyClient as never,
      unifiedClient as never
    );

    const result = await service.subscribeWebhooks("17841400001", "ig_token_123");
    expect(result).toEqual({ success: true });
    expect(legacyClient.post).toHaveBeenCalledTimes(1);

    const [pathArg, bodyArg, tokenArg] = legacyClient.post.mock.calls[0] as [
      string,
      URLSearchParams,
      string,
    ];
    expect(pathArg).toBe("17841400001/subscribed_apps");
    expect(tokenArg).toBe("ig_token_123");

    const fields = (bodyArg.get("subscribed_fields") ?? "")
      .split(",")
      .map((f) => f.trim())
      .filter(Boolean);
    expect(fields).toEqual([...INSTAGRAM_WEBHOOK_SUBSCRIBED_FIELDS]);
    expect(fields).not.toContain("feed");
    for (const field of fields) {
      expect(allowedInstagramFields.has(field)).toBe(true);
    }
  });
});
