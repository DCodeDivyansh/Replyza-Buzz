import { Router } from "express";

import {
  createAutomationController,
  listAutomationsController,
  getAutomationController,
  updateAutomationController,
  updateAutomationStatusController,
  deleteAutomationController,
  listExecutionsController,
  getExecutionController,
  rebindAutomationController,
  preflightDraftController,
  preflightAutomationController,
  testDmController,
  listFlaggedCommentsController,
  approveFlaggedCommentController,
  dismissFlaggedCommentController,
  saveAutomationAsTemplateController,
  listFaqHandoffsController,
  resolveFaqHandoffController,
  getAbResultsController,
  applyAbWinnerController,
  duplicateToFacebookController,
} from "../controllers/automation.controller";

import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";

const router = Router();

// All automation routes require authentication.
router.use(authenticate);

// Execution history & flagged comments endpoints (must precede /:id)
router.get("/executions", listExecutionsController);
router.get("/executions/:executionId", getExecutionController);
router.get("/flagged-comments", listFlaggedCommentsController);
router.post("/flagged-comments/:id/approve", requirePermission("comments:review"), approveFlaggedCommentController);
router.post("/flagged-comments/:id/dismiss", requirePermission("comments:review"), dismissFlaggedCommentController);
router.get("/faq-handoffs", listFaqHandoffsController);
router.patch("/faq-handoffs/:id/resolve", requirePermission("comments:review"), resolveFaqHandoffController);

router.post("/preflight", preflightDraftController);
router.post("/", requirePermission("automations:draft"), createAutomationController);
router.get("/", listAutomationsController);
router.get("/:id", getAutomationController);
router.get("/:id/executions", listExecutionsController);
router.post("/:id/rebind", requirePermission("automations:publish"), rebindAutomationController);
router.post("/:id/preflight", preflightAutomationController);
router.post("/:id/test-dm", requirePermission("automations:draft"), testDmController);
router.post("/:id/save-as-template", requirePermission("templates:use"), saveAutomationAsTemplateController);
router.get("/:id/ab-results", getAbResultsController);
router.post("/:id/ab-winner", requirePermission("automations:publish"), applyAbWinnerController);
router.post("/:id/duplicate-to-facebook", requirePermission("automations:draft"), duplicateToFacebookController);
router.patch("/:id", requirePermission("automations:draft"), updateAutomationController);
router.patch("/:id/status", requirePermission("automations:publish"), updateAutomationStatusController);
router.delete("/:id", requirePermission("automations:publish"), deleteAutomationController);

export default router;