import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  getPublicShopController,
  getShopSettingsController,
  updateShopSettingsController,
} from "../controllers/shop.controller";

export const publicShopRouter = Router();
publicShopRouter.get("/:slug", getPublicShopController);

export const shopSettingsRouter = Router();
shopSettingsRouter.use(authenticate);
shopSettingsRouter.get("/shop", getShopSettingsController);
shopSettingsRouter.patch("/shop", requirePermission("settings:shop"), updateShopSettingsController);
