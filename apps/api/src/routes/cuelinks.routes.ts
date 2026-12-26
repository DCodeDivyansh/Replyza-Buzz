import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  convertCuelinksController,
  deleteCuelinksController,
  getCuelinksController,
  upsertCuelinksController,
} from "../controllers/cuelinks.controller";

const router = Router();

router.use(authenticate);

router.get("/", getCuelinksController);
router.put("/", requirePermission("integrations:manage"), upsertCuelinksController);
router.delete("/", requirePermission("integrations:manage"), deleteCuelinksController);
router.post("/convert", requirePermission("products:write_links"), convertCuelinksController);

export default router;
