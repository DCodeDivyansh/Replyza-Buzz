import type { RequestHandler } from "express";
import { z } from "zod";
import {
  acceptTeamInvite,
  createTeamInvite,
  listTeamMembersAndInvites,
  listUserWorkspaces,
  removeTeamMember,
  revokeTeamInvite,
  TeamError,
  updateTeamMemberRole,
} from "../services/team.service";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";
import { isValidUuid } from "../utils/uuid";

const inviteSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  role: z.enum(["ADMIN", "HELPER", "VIEWER"]),
});

const acceptInviteSchema = z.object({
  token: z.string().trim().min(10, "Invalid invite token"),
});

const updateRoleSchema = z.object({
  role: z.enum(["ADMIN", "HELPER", "VIEWER"]),
});

export const listWorkspacesController: RequestHandler = async (req, res, next) => {
  try {
    const workspaces = await listUserWorkspaces(req.user!.id);
    res.status(200).json({ success: true, data: workspaces });
  } catch (err) {
    next(err);
  }
};

export const listTeamController: RequestHandler = async (req, res, next) => {
  try {
    const data = await listTeamMembersAndInvites(getWorkspaceOwnerId(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createInviteController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid invite payload",
      });
      return;
    }

    const result = await createTeamInvite(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      parsed.data
    );
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    if (err instanceof TeamError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const acceptInviteController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = acceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid invite token",
      });
      return;
    }

    const member = await acceptTeamInvite(req.user!.id, parsed.data.token);
    res.status(200).json({ success: true, data: member });
  } catch (err) {
    if (err instanceof TeamError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const updateMemberRoleController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid member ID" });
      return;
    }
    const parsed = updateRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: "Invalid role" });
      return;
    }

    const updated = await updateTeamMemberRole(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string,
      parsed.data.role
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof TeamError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const removeMemberController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid member ID" });
      return;
    }
    const result = await removeTeamMember(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    if (err instanceof TeamError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const revokeInviteController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid invite ID" });
      return;
    }
    const result = await revokeTeamInvite(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string
    );
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    if (err instanceof TeamError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};
