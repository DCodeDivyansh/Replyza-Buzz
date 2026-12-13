import crypto from "node:crypto";
import { prisma, type TeamRole } from "@replyza/database";
import { hashApiKey } from "../middleware/api-key.middleware";
import { recordAuditLog } from "./audit.service";

export const VALID_API_SCOPES = [
  "read:analytics",
  "read:products",
  "read:commissions",
  "read:automations",
] as const;

export function generateRawApiKey(): {
  rawKey: string;
  keyPrefix: string;
  keyHash: string;
} {
  const secretPart = crypto.randomBytes(20).toString("hex");
  const rawKey = `rz_live_${secretPart}`;
  const keyPrefix = rawKey.slice(0, 12);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export async function listApiKeys(workspaceOwnerId: string) {
  return prisma.apiKey.findMany({
    where: { workspaceOwnerId },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createApiKey(
  workspaceOwnerId: string,
  actorUserId: string,
  actorRole: TeamRole,
  input: { name: string; scopes: string[] }
) {
  const { rawKey, keyPrefix, keyHash } = generateRawApiKey();

  const created = await prisma.apiKey.create({
    data: {
      workspaceOwnerId,
      name: input.name.trim(),
      keyPrefix,
      keyHash,
      scopes: input.scopes,
    },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  });

  recordAuditLog({
    workspaceOwnerId,
    actorUserId,
    actorRole,
    action: "API_KEY_CREATED",
    entityType: "ApiKey",
    entityId: created.id,
    metadata: { name: created.name, scopes: created.scopes },
  });

  return { apiKey: created, rawKey };
}

export async function revokeApiKey(
  workspaceOwnerId: string,
  actorUserId: string,
  actorRole: TeamRole,
  apiKeyId: string
) {
  const existing = await prisma.apiKey.findFirst({
    where: { id: apiKeyId, workspaceOwnerId },
    select: { id: true, name: true },
  });

  if (!existing) return null;

  const revoked = await prisma.apiKey.update({
    where: { id: apiKeyId },
    data: { revokedAt: new Date() },
    select: { id: true, revokedAt: true },
  });

  recordAuditLog({
    workspaceOwnerId,
    actorUserId,
    actorRole,
    action: "API_KEY_REVOKED",
    entityType: "ApiKey",
    entityId: apiKeyId,
    metadata: { name: existing.name },
  });

  return revoked;
}
