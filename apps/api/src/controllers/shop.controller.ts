import type { RequestHandler } from "express";
import { z } from "zod";
import { getPublicShopBySlug, getShopSettings, ShopError, updateShopSettings } from "../services/shop.service";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";
import { recordAuditLog } from "../services/audit.service";

const updateShopSchema = z.object({
  shopSlug: z.string().trim().min(2).max(60).nullable().optional(),
  shopTitle: z.string().trim().max(120).nullable().optional(),
  shopBio: z.string().trim().max(400).nullable().optional(),
  shopEnabled: z.boolean().optional(),
  shopHideOutOfStock: z.boolean().optional(),
});

export const getPublicShopController: RequestHandler = async (req, res, next) => {
  try {
    const data = await getPublicShopBySlug(String(req.params.slug || ""));
    res.status(200).json({ success: true, data });
  } catch (err) {
    if (err instanceof ShopError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const getShopSettingsController: RequestHandler = async (req, res, next) => {
  try {
    const data = await getShopSettings(req.user!.id);
    res.status(200).json({ success: true, data });
  } catch (err) {
    if (err instanceof ShopError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const updateShopSettingsController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = updateShopSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid shop settings",
      });
      return;
    }
    const data = await updateShopSettings(getWorkspaceOwnerId(req), parsed.data);
    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "SETTINGS_UPDATED",
      entityType: "ShopSettings",
      metadata: parsed.data,
      ipAddress: req.ip,
    });
    res.status(200).json({ success: true, data });
  } catch (err) {
    if (err instanceof ShopError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};
