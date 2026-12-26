import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  createManualCommissionController,
  importCommissionsCsvController,
} from "../controllers/commission.controller";

const router = Router();

router.use(authenticate);

router.post("/import-csv", requirePermission("products:write_links"), importCommissionsCsvController);
router.post("/manual", requirePermission("products:write_links"), createManualCommissionController);

export default router;
