import { Router } from "express";
import { authenticateApiKey } from "../middleware/api-key.middleware";
import { getAnalyticsOverview } from "../services/analytics.service";
import { listProducts } from "../services/product.service";
import { getCommissionAnalytics } from "../services/commission.service";
import { getUserAutomations } from "../services/automation.service";

const router = Router();

router.get(
  "/analytics/overview",
  authenticateApiKey("read:analytics"),
  async (req, res, next) => {
    try {
      const range = typeof req.query.range === "string" ? req.query.range : "30d";
      const data = await getAnalyticsOverview(req.apiKeyAuth!.workspaceOwnerId, range);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/products",
  authenticateApiKey("read:products"),
  async (req, res, next) => {
    try {
      const data = await listProducts(req.apiKeyAuth!.workspaceOwnerId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/commissions",
  authenticateApiKey("read:commissions"),
  async (req, res, next) => {
    try {
      const range = typeof req.query.range === "string" ? req.query.range : "30d";
      const data = await getCommissionAnalytics(req.apiKeyAuth!.workspaceOwnerId, range);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/automations",
  authenticateApiKey("read:automations"),
  async (req, res, next) => {
    try {
      const data = await getUserAutomations(req.apiKeyAuth!.workspaceOwnerId);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
