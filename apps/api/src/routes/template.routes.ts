import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  getTemplatesController,
  getTemplateByIdController,
  createTemplateController,
  updateTemplateController,
  duplicateTemplateController,
  deleteTemplateController,
  cloneTemplateController,
} from "../controllers/template.controller";

const router = Router();

router.use(authenticate);

router.get("/", getTemplatesController);
router.post("/", requirePermission("templates:use"), createTemplateController);
router.get("/:id", getTemplateByIdController);
router.patch("/:id", requirePermission("templates:use"), updateTemplateController);
router.post("/:id/duplicate", requirePermission("templates:use"), duplicateTemplateController);
router.post("/:id/clone", requirePermission("templates:use"), cloneTemplateController);
router.delete("/:id", requirePermission("templates:use"), deleteTemplateController);

export default router;
