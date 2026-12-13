import type { RequestHandler } from "express";
import { z } from "zod";
import { prisma, type DeviceType } from "@replyza/database";
import { verifyAccessToken } from "../utils/jwt";

const visitPayloadSchema = z.object({
  visitorId: z.string().trim().min(1).max(120),
  path: z.string().trim().min(1).max(500),
  referrer: z.string().trim().max(1000).nullable().optional(),
});

const BOT_UA_PATTERN =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|headless|lighthouse|uptime|curl|wget|python-requests/i;

export function isBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  return BOT_UA_PATTERN.test(userAgent);
}

export function detectDeviceType(userAgent?: string | null): DeviceType {
  if (!userAgent) return "OTHER";
  const ua = userAgent.toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return "TABLET";
  }
  if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    return "MOBILE";
  }
  if (/windows|macintosh|linux|x11|cros/i.test(ua)) {
    return "DESKTOP";
  }
  return "OTHER";
}

function tryExtractUserId(req: Parameters<RequestHandler>[0]): string | null {
  try {
    const authHeader = req.headers.authorization;
    const bearer =
      authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null;
    const cookieToken =
      typeof req.cookies?.replyza_access === "string"
        ? req.cookies.replyza_access
        : null;
    const token = bearer || cookieToken;
    if (!token) return null;
    const payload = verifyAccessToken(token);
    return payload.userId || null;
  } catch {
    return null;
  }
}

export const recordSiteVisitController: RequestHandler = (req, res) => {
  const parsed = visitPayloadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid telemetry payload" });
    return;
  }

  const { visitorId, path, referrer } = parsed.data;
  const userAgent = req.get("user-agent") ?? null;

  if (path.startsWith("/admin") || isBotUserAgent(userAgent)) {
    res.status(202).json({ success: true, ignored: true });
    return;
  }

  const deviceType = detectDeviceType(userAgent);
  const userId = tryExtractUserId(req);

  void prisma.siteVisit
    .create({
      data: {
        visitorId,
        path: path.slice(0, 500),
        referrer: referrer ? referrer.slice(0, 1000) : null,
        userAgent: userAgent ? userAgent.slice(0, 500) : null,
        deviceType,
        userId,
      },
    })
    .catch(() => {});

  res.status(202).json({ success: true });
};
