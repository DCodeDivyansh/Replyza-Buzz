import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import {
  createManualCommissionController,
  importCommissionsCsvController,
} from "../controllers/commission.controller";

const router = Router();

router.use(authenticate);

router.post("/import-csv", importCommissionsCsvController);
router.post("/manual", createManualCommissionController);

export default router;
