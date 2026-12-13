import crypto from "node:crypto";
import type { RequestHandler } from "express";
import { prisma } from "@replyza/database";

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function hasApiKeyScope(scopes: string[], requiredScope: string): boolean {
  return scopes.includes(requiredScope) || scopes.includes("*");
}

export function authenticateApiKey(requiredScope: string): RequestHandler {
  return async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      res.status(401).json({ success: false, message: "API key required" });
      return;
    }

    const match = authHeader.match(/^Bearer\s+(rz_live_\S+)$/);
    if (!match) {
      res.status(401).json({ success: false, message: "Invalid API key format" });
      return;
    }

    const rawKey = match[1];
    const keyHash = hashApiKey(rawKey);

    try {
      const key = await prisma.apiKey.findUnique({
        where: { keyHash },
        select: {
          id: true,
          workspaceOwnerId: true,
          scopes: true,
          revokedAt: true,
        },
      });

      if (!key || key.revokedAt) {
        res.status(401).json({ success: false, message: "API key is invalid or revoked" });
        return;
      }

      if (!hasApiKeyScope(key.scopes, requiredScope)) {
        res.status(403).json({
          success: false,
          message: `API key missing required scope: ${requiredScope}`,
        });
        return;
      }

      req.apiKeyAuth = {
        workspaceOwnerId: key.workspaceOwnerId,
        apiKeyId: key.id,
        scopes: key.scopes,
      };

      void prisma.apiKey
        .update({
          where: { id: key.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => {});

      next();
    } catch (err) {
      next(err);
    }
  };
}
