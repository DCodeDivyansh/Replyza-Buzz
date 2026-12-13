import { prisma, type TeamRole } from "@replyza/database";

const SENSITIVE_KEY_PATTERN = /(token|secret|password|apikey|api_key|keyhash|hash|authorization)/i;

export function sanitizeAuditMetadata(
  metadata: Record<string, unknown> | null | undefined
): Record<string, unknown> | undefined {
  if (!metadata) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = "[REDACTED]";
      continue;
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      clean[k] = sanitizeAuditMetadata(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export interface RecordAuditLogInput {
  workspaceOwnerId: string;
  actorUserId: string;
  actorRole: TeamRole;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export function recordAuditLog(input: RecordAuditLogInput): void {
  const sanitized = sanitizeAuditMetadata(input.metadata);
  void prisma.auditLog
    .create({
      data: {
        workspaceOwnerId: input.workspaceOwnerId,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: sanitized ? (sanitized as object) : undefined,
        ipAddress: input.ipAddress ?? null,
      },
    })
    .catch(() => {});
}

export interface ListAuditLogsFilter {
  action?: string;
  entityType?: string;
  actorUserId?: string;
  limit?: number;
  cursor?: string;
}

export async function listAuditLogs(
  workspaceOwnerId: string,
  filter: ListAuditLogsFilter = {}
) {
  const take = Math.min(100, Math.max(1, filter.limit ?? 30));

  const rows = await prisma.auditLog.findMany({
    where: {
      workspaceOwnerId,
      ...(filter.action ? { action: filter.action } : {}),
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.actorUserId ? { actorUserId: filter.actorUserId } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > take;
  const items = hasMore ? rows.slice(0, take) : rows;
  const nextCursor = hasMore ? items[items.length - 1]?.id ?? null : null;

  return { items, nextCursor };
}

export function formatAuditLogsCsv(
  rows: Array<{
    id: string;
    createdAt: Date | string;
    actorUserId: string;
    actorRole: string;
    action: string;
    entityType: string;
    entityId: string | null;
    ipAddress: string | null;
  }>
): string {
  const header = "ID,Timestamp,Actor User ID,Role,Action,Entity Type,Entity ID,IP Address";
  const lines = rows.map((r) => {
    const ts = r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt);
    return [
      r.id,
      ts,
      r.actorUserId,
      r.actorRole,
      `"${r.action.replace(/"/g, '""')}"`,
      `"${r.entityType.replace(/"/g, '""')}"`,
      r.entityId ?? "",
      r.ipAddress ?? "",
    ].join(",");
  });
  return [header, ...lines].join("\n");
}

export async function exportAuditLogsCsv(
  workspaceOwnerId: string,
  filter: ListAuditLogsFilter = {}
): Promise<string> {
  const { items } = await listAuditLogs(workspaceOwnerId, { ...filter, limit: 100 });
  return formatAuditLogsCsv(items);
}
