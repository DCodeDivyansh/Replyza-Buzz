import type { RequestHandler } from "express";
import { prisma } from "@replyza/database";
import { env } from "../config/env";

export function parseSuperAdminEmails(raw?: string): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isSuperAdminEmail(
  email?: string | null,
  rawOverride?: string
): boolean {
  if (!email) return false;
  const allowed = parseSuperAdminEmails(rawOverride ?? env.SUPER_ADMIN_EMAILS);
  return allowed.has(email.trim().toLowerCase());
}

export const requireSuperAdmin: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (!user || !isSuperAdminEmail(user.email)) {
      res.status(403).json({
        success: false,
        message: "Forbidden: super-admin access required",
      });
      return;
    }

    next();
  } catch (error) {
    next(error);
  }
};
