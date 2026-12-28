import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@replyza/database";
import { encryptToken } from "../../apps/api/src/utils/token-encryption";
import { metaGraphService } from "../../apps/api/src/services/meta-graph.service";
import { sendTestDm, AutomationError } from "../../apps/api/src/services/automation.service";
import { sendAccountDirectMessage } from "../../apps/api/src/controllers/instagram-account.controller";

describe("Meta App Review Live DM Flow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sendTestDm throws AutomationError (502) with Meta error instead of falling back to simulated mode", async () => {
    const encryptedToken = encryptToken("live_ig_token_123");

    vi.spyOn(prisma.automation, "findFirst").mockResolvedValue({
      id: "auto-1",
      platform: "INSTAGRAM",
      dmMessageText: "Hello from Replyza!",
      dmLink: null,
      productIntroText: null,
      productClosingText: null,
      products: [],
      facebookPage: null,
      instagramAccount: {
        id: "acc-1",
        username: "creator_shop",
        instagramUserId: "17841400001",
        status: "ACTIVE",
        encryptedAccessToken: encryptedToken,
      },
    } as never);

    vi.spyOn(metaGraphService, "sendDirectMessage").mockRejectedValue(
      new Error("(#10) This message is sent outside of allowed window.")
    );

    await expect(
      sendTestDm("user-1", "auto-1", "9876543210")
    ).rejects.toThrowError(
      new AutomationError("(#10) This message is sent outside of allowed window.", 502)
    );
  });

  it("sendAccountDirectMessage calls metaGraphService.sendDirectMessage and returns messageId on success", async () => {
    const encryptedToken = encryptToken("live_ig_token_456");

    vi.spyOn(prisma.instagramAccount, "findFirst").mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      instagramUserId: "17841400001",
      username: "creator_shop",
      status: "ACTIVE",
      encryptedAccessToken: encryptedToken,
    } as never);

    const sendSpy = vi
      .spyOn(metaGraphService, "sendDirectMessage")
      .mockResolvedValue({ message_id: "m_live_123" });

    const req = {
      params: { id: "11111111-1111-4111-8111-111111111111" },
      body: { recipientIgsid: "999888777", message: "Hi there!" },
      user: { id: "user-1", familyId: "fam-1" },
      workspace: { ownerUserId: "user-1", role: "OWNER" },
    } as unknown as Parameters<typeof sendAccountDirectMessage>[0];

    let statusCode = 0;
    let body: unknown = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    } as unknown as Parameters<typeof sendAccountDirectMessage>[1];

    await sendAccountDirectMessage(req, res, vi.fn());

    expect(sendSpy).toHaveBeenCalledWith(
      "17841400001",
      "999888777",
      "Hi there!",
      "live_ig_token_456"
    );
    expect(statusCode).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { messageId: "m_live_123", recipientIgsid: "999888777" },
    });
  });

  it("sendAccountDirectMessage surfaces Meta Graph API errors with HTTP 502", async () => {
    const encryptedToken = encryptToken("live_ig_token_789");

    vi.spyOn(prisma.instagramAccount, "findFirst").mockResolvedValue({
      id: "11111111-1111-4111-8111-111111111111",
      instagramUserId: "17841400001",
      username: "creator_shop",
      status: "ACTIVE",
      encryptedAccessToken: encryptedToken,
    } as never);

    vi.spyOn(metaGraphService, "sendDirectMessage").mockRejectedValue(
      new Error("(#200) Permissions error")
    );

    const req = {
      params: { id: "11111111-1111-4111-8111-111111111111" },
      body: { recipientIgsid: "999888777", message: "Hi there!" },
      user: { id: "user-1", familyId: "fam-1" },
      workspace: { ownerUserId: "user-1", role: "OWNER" },
    } as unknown as Parameters<typeof sendAccountDirectMessage>[0];

    let statusCode = 0;
    let body: unknown = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
    } as unknown as Parameters<typeof sendAccountDirectMessage>[1];

    await sendAccountDirectMessage(req, res, vi.fn());

    expect(statusCode).toBe(502);
    expect(body).toEqual({
      success: false,
      message: "(#200) Permissions error",
    });
  });
});
