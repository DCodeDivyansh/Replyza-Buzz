import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import {
  exportAnalyticsCsvController,
  getAnalyticsOverviewController,
  getAnalyticsRankingsController,
  getCommissionAnalyticsController,
} from "../controllers/analytics.controller";

const router = Router();

router.use(authenticate);

router.get("/overview", getAnalyticsOverviewController);
router.get("/rankings", getAnalyticsRankingsController);
router.get("/export", exportAnalyticsCsvController);
router.get("/commissions", getCommissionAnalyticsController);

export default router;
