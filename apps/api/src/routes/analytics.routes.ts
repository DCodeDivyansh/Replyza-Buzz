import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import {
  exportAnalyticsCsvController,
  getAnalyticsOverviewController,
  getAnalyticsRankingsController,
} from "../controllers/analytics.controller";

const router = Router();

router.use(authenticate);

router.get("/overview", getAnalyticsOverviewController);
router.get("/rankings", getAnalyticsRankingsController);
router.get("/export", exportAnalyticsCsvController);

export default router;
