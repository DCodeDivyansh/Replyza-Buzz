import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { recordSiteVisitController } from "../controllers/telemetry.controller";
import { getRateLimitKey } from "../middleware/rate-limit.middleware";

const router = Router();

const telemetryRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: getRateLimitKey,
});

router.post("/visit", telemetryRateLimiter, recordSiteVisitController);

export default router;
