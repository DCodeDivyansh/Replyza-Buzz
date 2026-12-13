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
} from "../controllers/automation.controller";

import { authenticate } from "../middleware/auth.middleware";

const router = Router();

// All automation routes require authentication.
router.use(authenticate);

// Execution history & flagged comments endpoints (must precede /:id)
router.get("/executions", listExecutionsController);
router.get("/executions/:executionId", getExecutionController);
router.get("/flagged-comments", listFlaggedCommentsController);
router.post("/flagged-comments/:id/approve", approveFlaggedCommentController);
router.post("/flagged-comments/:id/dismiss", dismissFlaggedCommentController);
router.get("/faq-handoffs", listFaqHandoffsController);
router.patch("/faq-handoffs/:id/resolve", resolveFaqHandoffController);

router.post("/preflight", preflightDraftController);
router.post("/", createAutomationController);
router.get("/", listAutomationsController);
router.get("/:id", getAutomationController);
router.get("/:id/executions", listExecutionsController);
router.post("/:id/rebind", rebindAutomationController);
router.post("/:id/preflight", preflightAutomationController);
router.post("/:id/test-dm", testDmController);
router.post("/:id/save-as-template", saveAutomationAsTemplateController);
router.get("/:id/ab-results", getAbResultsController);
router.post("/:id/ab-winner", applyAbWinnerController);
router.patch("/:id", updateAutomationController);
router.patch("/:id/status", updateAutomationStatusController);
router.delete("/:id", deleteAutomationController);

export default router;