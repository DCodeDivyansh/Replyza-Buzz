import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  exportAuditLogsCsvController,
  listAuditLogsController,
} from "../controllers/audit.controller";

const router = Router();

router.use(authenticate);
router.use(requirePermission("audit:read"));

router.get("/", listAuditLogsController);
router.get("/export", exportAuditLogsCsvController);

export default router;
