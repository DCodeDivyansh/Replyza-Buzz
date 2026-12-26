import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import { errorHandler } from "../../apps/api/src/middleware/error.middleware";
import { getRateLimitKey } from "../../apps/api/src/middleware/rate-limit.middleware";
import { requirePermission } from "../../apps/api/src/middleware/rbac.middleware";

describe("QA Audit Bug Fixes", () => {
  it("errorHandler returns 400 INVALID_JSON on malformed JSON SyntaxError", () => {
    const syntaxErr = Object.assign(new SyntaxError("Unexpected token b in JSON"), {
      status: 400,
    });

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
    } as unknown as Response;

    errorHandler(syntaxErr, {} as Request, res, vi.fn() as NextFunction);

    expect(statusCode).toBe(400);
    expect(body).toEqual({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Invalid JSON payload",
      },
    });
  });

  it("errorHandler masks internal Prisma paths and returns 500 Something went wrong", () => {
    const prismaErr = new Error(
      "Invalid `prisma.user.findFirst()` invocation in E:\\Study\\Website\\replyza\\apps\\api\\dist\\services\\shop.service.js:78"
    );

    let statusCode = 0;
    let body: Record<string, unknown> | null = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: Record<string, unknown>) {
        body = payload;
        return this;
      },
    } as unknown as Response;

    errorHandler(prismaErr, {} as Request, res, vi.fn() as NextFunction);

    expect(statusCode).toBe(500);
    expect(JSON.stringify(body)).not.toContain("prisma");
    expect(JSON.stringify(body)).not.toContain("shop.service");
    expect(body).toEqual({
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Something went wrong",
      },
    });
  });

  it("getRateLimitKey normalizes IPv6 addresses via ipKeyGenerator", () => {
    const req = {
      headers: {},
      socket: { remoteAddress: "2001:0db8:85a3:0000:0000:8a2e:0370:7334" },
    } as unknown as Request;

    const key = getRateLimitKey(req);
    expect(key).toContain("/");
  });

  it("requirePermission blocks VIEWER from mutating permissions", () => {
    const guard = requirePermission("products:write_links");
    const req = {
      user: { id: "u1", familyId: "f1" },
      workspace: { ownerUserId: "owner1", role: "VIEWER" as const },
    } as unknown as Request;

    let statusCode = 0;
    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    } as unknown as Response;
    const next = vi.fn();

    guard(req, res, next);
    expect(statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });
});
