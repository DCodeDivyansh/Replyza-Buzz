import type { RequestHandler } from "express";
import type { TeamRole } from "@replyza/database";

export type Permission =
  | "workspace:read"
  | "automations:draft"
  | "automations:publish"
  | "products:read"
  | "products:write_links"
  | "templates:use"
  | "comments:review"
  | "settings:shop"
  | "settings:team"
  | "integrations:manage"
  | "audit:read";

const ROLE_PERMISSIONS: Record<TeamRole, Set<Permission>> = {
  OWNER: new Set<Permission>([
    "workspace:read",
    "automations:draft",
    "automations:publish",
    "products:read",
    "products:write_links",
    "templates:use",
    "comments:review",
    "settings:shop",
    "settings:team",
    "integrations:manage",
    "audit:read",
  ]),
  ADMIN: new Set<Permission>([
    "workspace:read",
    "automations:draft",
    "automations:publish",
    "products:read",
    "products:write_links",
    "templates:use",
    "comments:review",
    "settings:shop",
    "audit:read",
  ]),
  HELPER: new Set<Permission>([
    "workspace:read",
    "automations:draft",
    "products:read",
    "templates:use",
    "comments:review",
  ]),
  VIEWER: new Set<Permission>(["workspace:read", "products:read"]),
};

export function hasRolePermission(role: TeamRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getWorkspaceOwnerId(req: Parameters<RequestHandler>[0]): string {
  return req.workspace?.ownerUserId ?? req.user!.id;
}

export function getWorkspaceRole(req: Parameters<RequestHandler>[0]): TeamRole {
  return req.workspace?.role ?? "OWNER";
}

export function requirePermission(permission: Permission): RequestHandler {
  return (req, res, next) => {
    const role = getWorkspaceRole(req);
    if (!hasRolePermission(role, permission)) {
      res.status(403).json({
        success: false,
        message: `Role ${role} does not have permission (${permission})`,
      });
      return;
    }
    next();
  };
}
