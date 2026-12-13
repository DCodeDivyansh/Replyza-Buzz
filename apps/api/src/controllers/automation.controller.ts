
import type { RequestHandler } from "express";
import {
  AutomationError,
  createAutomation,
  getUserAutomations,
  getAutomationById,
  updateAutomation,
  updateAutomationStatus,
  deleteAutomation,
  listUserExecutions,
  getUserExecutionById,
  rebindScheduledAutomation,
  runAutomationPreflight,
  runAutomationPreflightById,
  sendTestDm,
  listFlaggedComments,
  approveFlaggedComment,
  dismissFlaggedComment,
  listFaqHandoffs,
  resolveFaqHandoff,
  getAbResults,
  applyAbWinner,
  duplicateAutomationToFacebook,
} from "../services/automation.service";
import { saveAutomationAsTemplate } from "../services/template.service";

import {
  createAutomationSchema,
  updateAutomationSchema,
  automationStatusSchema,
  rebindAutomationSchema,
  preflightDraftSchema,
  testDmSchema,
} from "../validators/automation.validator";
import { isValidUuid } from "../utils/uuid";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";
import { recordAuditLog } from "../services/audit.service";

// Create automation.
export const createAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const parsed = createAutomationSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid automation data",
        errors: parsed.error.flatten()
      });
      return;
    }

    const automation = await createAutomation(
      getWorkspaceOwnerId(req),
      parsed.data
    );

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "AUTOMATION_CREATED",
      entityType: "Automation",
      entityId: automation.id,
      metadata: { name: automation.name },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      message: "Automation created successfully",
      data: automation
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
      return;
    }

    next(error);
  }
};

// List user's automations.
export const listAutomationsController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const automations = await getUserAutomations(req.user!.id);

    res.status(200).json({
      success: true,
      data: automations
    });
  } catch (error) {
    next(error);
  }
};

// Get one automation.
export const getAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format"
      });
      return;
    }

    const automation = await getAutomationById(
      req.user!.id,
      req.params.id as string
    );

    res.status(200).json({
      success: true,
      data: automation
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
      return;
    }

    next(error);
  }
};

// Update automation.
export const updateAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format"
      });
      return;
    }

    const parsed = updateAutomationSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid automation data",
        errors: parsed.error.flatten()
      });
      return;
    }

    const automation = await updateAutomation(
      req.user!.id,
      req.params.id as string,
      parsed.data
    );

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "AUTOMATION_UPDATED",
      entityType: "Automation",
      entityId: automation.id,
      metadata: { name: automation.name },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: "Automation updated successfully",
      data: automation
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
      return;
    }

    next(error);
  }
};

// Activate or pause automation.
export const updateAutomationStatusController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format"
      });
      return;
    }

    const parsed = automationStatusSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid automation status",
        errors: parsed.error.flatten()
      });
      return;
    }

    const automation = await updateAutomationStatus(
      getWorkspaceOwnerId(req),
      req.params.id as string,
      parsed.data.status
    );

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action:
        parsed.data.status === "ACTIVE"
          ? "AUTOMATION_ACTIVATED"
          : "AUTOMATION_STATUS_CHANGED",
      entityType: "Automation",
      entityId: automation.id,
      metadata: { status: parsed.data.status },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: "Automation status updated successfully",
      data: automation
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
      return;
    }

    next(error);
  }
};

// Delete automation.
export const deleteAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format"
      });
      return;
    }

    const result = await deleteAutomation(
      req.user!.id,
      req.params.id as string
    );

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "AUTOMATION_DELETED",
      entityType: "Automation",
      entityId: req.params.id as string,
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: "Automation deleted successfully",
      data: result
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message
      });
      return;
    }

    next(error);
  }
};

export const listExecutionsController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const automationId =
      typeof req.query.automationId === "string"
        ? req.query.automationId
        : typeof req.params.id === "string"
          ? req.params.id
          : undefined;
    const instagramAccountId =
      typeof req.query.instagramAccountId === "string"
        ? req.query.instagramAccountId
        : undefined;
    const status =
      typeof req.query.status === "string" ? req.query.status : undefined;
    const page =
      typeof req.query.page === "string" ? Number.parseInt(req.query.page, 10) : 1;
    const limit =
      typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 25;

    const result = await listUserExecutions(req.user!.id, {
      automationId,
      instagramAccountId,
      status,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 25,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const getExecutionController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.executionId)) {
      res.status(400).json({
        success: false,
        message: "Invalid execution ID format",
      });
      return;
    }

    const execution = await getUserExecutionById(
      req.user!.id,
      req.params.executionId as string
    );

    res.status(200).json({
      success: true,
      data: execution,
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
};

export const rebindAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format",
      });
      return;
    }

    const parsed = rebindAutomationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid rebind options",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const updated = await rebindScheduledAutomation(
      req.user!.id,
      req.params.id as string,
      parsed.data.bindingWindowMinutes
    );

    res.status(200).json({
      success: true,
      message: "Scheduled binding retry started",
      data: updated,
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
};

export const preflightDraftController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const parsed = preflightDraftSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid preflight payload",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const result = await runAutomationPreflight(req.user!.id, parsed.data);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
};

export const preflightAutomationController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format",
      });
      return;
    }

    const result = await runAutomationPreflightById(
      req.user!.id,
      req.params.id as string
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
};

export const testDmController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({
        success: false,
        message: "Invalid automation ID format",
      });
      return;
    }

    const parsed = testDmSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid test DM payload",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const result = await sendTestDm(
      req.user!.id,
      req.params.id as string,
      parsed.data.recipientIgId
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }
    next(error);
  }
};

export const listFlaggedCommentsController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
    const status =
      rawStatus === "PENDING" || rawStatus === "APPROVED_AND_SENT" || rawStatus === "DISMISSED"
        ? rawStatus
        : undefined;
    const items = await listFlaggedComments(req.user!.id, status);
    res.status(200).json({ success: true, data: items });
  } catch (error) {
    next(error);
  }
};

export const approveFlaggedCommentController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid flagged comment ID" });
      return;
    }
    const updated = await approveFlaggedComment(req.user!.id, req.params.id as string);
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

export const dismissFlaggedCommentController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid flagged comment ID" });
      return;
    }
    const updated = await dismissFlaggedComment(req.user!.id, req.params.id as string);
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

export const saveAutomationAsTemplateController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid automation ID format" });
      return;
    }

    const template = await saveAutomationAsTemplate(
      req.user!.id,
      req.params.id as string,
      {
        name: typeof req.body?.name === "string" ? req.body.name : undefined,
        category: typeof req.body?.category === "string" ? req.body.category : undefined,
        description:
          typeof req.body?.description === "string" ? req.body.description : undefined,
      }
    );

    if (!template) {
      res.status(404).json({ success: false, message: "Automation not found" });
      return;
    }

    res.status(201).json({ success: true, data: template });
  } catch (error) {
    next(error);
  }
};

export const listFaqHandoffsController: RequestHandler = async (req, res, next) => {
  try {
    const rawStatus = typeof req.query.status === "string" ? req.query.status : undefined;
    const status =
      rawStatus === "OPEN" || rawStatus === "RESOLVED" ? rawStatus : undefined;
    const items = await listFaqHandoffs(req.user!.id, status);
    res.status(200).json({ success: true, data: items });
  } catch (error) {
    next(error);
  }
};

export const resolveFaqHandoffController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid FAQ handoff ID" });
      return;
    }
    const updated = await resolveFaqHandoff(req.user!.id, req.params.id as string);
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

export const getAbResultsController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid automation ID format" });
      return;
    }
    const data = await getAbResults(req.user!.id, req.params.id as string);
    res.status(200).json({ success: true, data });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

export const applyAbWinnerController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid automation ID format" });
      return;
    }
    const winner = req.body?.winner;
    if (winner !== "A" && winner !== "B") {
      res.status(400).json({ success: false, message: "winner must be 'A' or 'B'" });
      return;
    }
    const updated = await applyAbWinner(req.user!.id, req.params.id as string, winner);
    res.status(200).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};

export const duplicateToFacebookController: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid automation ID format" });
      return;
    }

    const facebookPageId = req.body?.facebookPageId;
    if (!isValidUuid(facebookPageId)) {
      res.status(400).json({ success: false, message: "Valid facebookPageId is required" });
      return;
    }

    const created = await duplicateAutomationToFacebook(
      req.user!.id,
      req.params.id as string,
      {
        facebookPageId,
        mediaId: typeof req.body?.mediaId === "string" ? req.body.mediaId : null,
        mediaPermalink:
          typeof req.body?.mediaPermalink === "string"
            ? req.body.mediaPermalink
            : null,
        facebookMediaType:
          req.body?.facebookMediaType === "POST" || req.body?.facebookMediaType === "REEL"
            ? req.body.facebookMediaType
            : null,
        name: typeof req.body?.name === "string" ? req.body.name : undefined,
      }
    );

    res.status(201).json({ success: true, data: created });
  } catch (error) {
    if (error instanceof AutomationError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    next(error);
  }
};
