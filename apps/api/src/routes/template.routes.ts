import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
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
router.post("/", createTemplateController);
router.get("/:id", getTemplateByIdController);
router.patch("/:id", updateTemplateController);
router.post("/:id/duplicate", duplicateTemplateController);
router.post("/:id/clone", cloneTemplateController);
router.delete("/:id", deleteTemplateController);

export default router;
