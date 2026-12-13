import crypto from "node:crypto";
import { prisma, type TeamRole } from "@replyza/database";
import { env } from "../config/env";
import { recordAuditLog } from "./audit.service";

export class TeamError extends Error {
  constructor(
    message: string,
    public statusCode: number
  ) {
    super(message);
    this.name = "TeamError";
  }
}

export async function listUserWorkspaces(userId: string) {
  const [selfUser, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, shopTitle: true },
    }),
    prisma.teamMember.findMany({
      where: { memberUserId: userId },
      include: {
        owner: {
          select: { id: true, email: true, shopTitle: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const workspaces = [
    ...(selfUser
      ? [
          {
            ownerUserId: selfUser.id,
            label: selfUser.shopTitle || selfUser.email,
            email: selfUser.email,
            role: "OWNER" as const,
            isPersonal: true,
          },
        ]
      : []),
    ...memberships.map((m) => ({
      ownerUserId: m.ownerUserId,
      label: m.owner.shopTitle || m.owner.email,
      email: m.owner.email,
      role: m.role,
      isPersonal: false,
    })),
  ];

  return workspaces;
}

export async function listTeamMembersAndInvites(ownerUserId: string) {
  const [members, invites] = await Promise.all([
    prisma.teamMember.findMany({
      where: { ownerUserId },
      include: {
        memberUser: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.teamInvite.findMany({
      where: { ownerUserId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return {
    members: members.map((m) => ({
      id: m.id,
      memberUserId: m.memberUserId,
      email: m.memberUser.email,
      role: m.role,
      createdAt: m.createdAt,
    })),
    invites: invites.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      status: i.status,
      expiresAt: i.expiresAt,
      createdAt: i.createdAt,
    })),
  };
}

export async function createTeamInvite(
  ownerUserId: string,
  actorUserId: string,
  actorRole: TeamRole,
  input: { email: string; role: "ADMIN" | "HELPER" | "VIEWER" }
) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const owner = await prisma.user.findUnique({
    where: { id: ownerUserId },
    select: { email: true },
  });
  if (owner?.email.toLowerCase() === normalizedEmail) {
    throw new TeamError("You are already the owner of this workspace", 400);
  }

  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const invite = await prisma.teamInvite.create({
    data: {
      ownerUserId,
      email: normalizedEmail,
      role: input.role,
      tokenHash,
      status: "PENDING",
      expiresAt,
    },
  });

  recordAuditLog({
    workspaceOwnerId: ownerUserId,
    actorUserId,
    actorRole,
    action: "TEAM_INVITE_CREATED",
    entityType: "TeamInvite",
    entityId: invite.id,
    metadata: { email: normalizedEmail, role: input.role },
  });

  return {
    invite: {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      status: invite.status,
      expiresAt: invite.expiresAt,
      createdAt: invite.createdAt,
    },
    inviteToken: rawToken,
    inviteUrl: `${env.FRONTEND_URL}/settings?inviteToken=${encodeURIComponent(rawToken)}`,
  };
}

export async function acceptTeamInvite(userId: string, rawToken: string) {
  const tokenHash = crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
  const invite = await prisma.teamInvite.findUnique({
    where: { tokenHash },
  });

  if (!invite || invite.status !== "PENDING") {
    throw new TeamError("Invite is invalid or already used", 400);
  }

  if (invite.expiresAt.getTime() <= Date.now()) {
    await prisma.teamInvite.update({
      where: { id: invite.id },
      data: { status: "EXPIRED" },
    });
    throw new TeamError("Invite has expired", 400);
  }

  const member = await prisma.$transaction(async (tx) => {
    const tm = await tx.teamMember.upsert({
      where: {
        ownerUserId_memberUserId: {
          ownerUserId: invite.ownerUserId,
          memberUserId: userId,
        },
      },
      create: {
        ownerUserId: invite.ownerUserId,
        memberUserId: userId,
        role: invite.role,
      },
      update: {
        role: invite.role,
      },
    });

    await tx.teamInvite.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED" },
    });

    return tm;
  });

  recordAuditLog({
    workspaceOwnerId: invite.ownerUserId,
    actorUserId: userId,
    actorRole: member.role,
    action: "TEAM_INVITE_ACCEPTED",
    entityType: "TeamMember",
    entityId: member.id,
    metadata: { role: member.role },
  });

  return member;
}

export async function updateTeamMemberRole(
  ownerUserId: string,
  actorUserId: string,
  actorRole: TeamRole,
  memberId: string,
  role: "ADMIN" | "HELPER" | "VIEWER"
) {
  const existing = await prisma.teamMember.findFirst({
    where: { id: memberId, ownerUserId },
  });
  if (!existing) {
    throw new TeamError("Team member not found", 404);
  }
  if (existing.role === "OWNER") {
    throw new TeamError("Cannot change the workspace owner role", 400);
  }

  const updated = await prisma.teamMember.update({
    where: { id: memberId },
    data: { role },
  });

  recordAuditLog({
    workspaceOwnerId: ownerUserId,
    actorUserId,
    actorRole,
    action: "TEAM_ROLE_CHANGED",
    entityType: "TeamMember",
    entityId: memberId,
    metadata: { previousRole: existing.role, nextRole: role },
  });

  return updated;
}

export async function removeTeamMember(
  ownerUserId: string,
  actorUserId: string,
  actorRole: TeamRole,
  memberId: string
) {
  const existing = await prisma.teamMember.findFirst({
    where: { id: memberId, ownerUserId },
  });
  if (!existing) {
    throw new TeamError("Team member not found", 404);
  }
  if (existing.role === "OWNER") {
    throw new TeamError("Cannot remove the workspace owner", 400);
  }

  await prisma.teamMember.delete({ where: { id: memberId } });

  recordAuditLog({
    workspaceOwnerId: ownerUserId,
    actorUserId,
    actorRole,
    action: "TEAM_MEMBER_REMOVED",
    entityType: "TeamMember",
    entityId: memberId,
    metadata: { memberUserId: existing.memberUserId, role: existing.role },
  });

  return { deleted: true };
}

export async function revokeTeamInvite(
  ownerUserId: string,
  actorUserId: string,
  actorRole: TeamRole,
  inviteId: string
) {
  const existing = await prisma.teamInvite.findFirst({
    where: { id: inviteId, ownerUserId },
  });
  if (!existing) {
    throw new TeamError("Invite not found", 404);
  }

  await prisma.teamInvite.update({
    where: { id: inviteId },
    data: { status: "REVOKED" },
  });

  recordAuditLog({
    workspaceOwnerId: ownerUserId,
    actorUserId,
    actorRole,
    action: "TEAM_INVITE_REVOKED",
    entityType: "TeamInvite",
    entityId: inviteId,
  });

  return { revoked: true };
}
