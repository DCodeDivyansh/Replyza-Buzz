import type { RequestHandler } from "express";
import { z } from "zod";
import { validateTemplateVariables } from "@replyza/shared";
import {
  listTemplates,
  getTemplateById,
  createCustomTemplate,
  updateCustomTemplate,
  duplicateTemplate,
  deleteCustomTemplate,
  cloneTemplateToAutomation,
} from "../services/template.service";
import { isValidUuid } from "../utils/uuid";
import { recordAuditLog } from "../services/audit.service";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";

const baseTemplateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.string().trim().max(50).optional(),
  description: z.string().trim().max(500).optional(),
  triggerType: z.enum(["ANY_COMMENT", "KEYWORD"]).default("KEYWORD"),
  keywords: z.array(z.string().trim().min(1).max(50)).default([]),
  publicReplyText: z.string().trim().min(1).max(500),
  dmMessageText: z.string().trim().min(1).max(2000),
  dmLink: z.string().url().optional(),
  followRequired: z.boolean().default(false),
  followInstructionText: z.string().trim().max(1000).optional(),
  followSuccessText: z.string().trim().max(1000).optional(),
  followFallbackText: z.string().trim().max(1000).optional(),
});

function validateTemplateFields(
  data: {
    publicReplyText?: string;
    dmMessageText?: string;
    followInstructionText?: string;
    followSuccessText?: string;
    followFallbackText?: string;
  },
  ctx: z.RefinementCtx
) {
  for (const [key, val] of [
    ["publicReplyText", data.publicReplyText],
    ["dmMessageText", data.dmMessageText],
    ["followInstructionText", data.followInstructionText],
    ["followSuccessText", data.followSuccessText],
    ["followFallbackText", data.followFallbackText],
  ] as const) {
    if (!val) continue;
    const check = validateTemplateVariables(val);
    if (!check.valid) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: `Unsupported variable(s): ${check.unsupportedVariables.map((v) => `{{${v}}}`).join(", ")}`,
      });
    }
  }
}

const createTemplateValidator = baseTemplateSchema.superRefine(validateTemplateFields);

const updateTemplateValidator = baseTemplateSchema
  .partial()
  .strict()
  .superRefine(validateTemplateFields);

export const getTemplatesController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const templates = await listTemplates(userId);

    res.status(200).json({
      success: true,
      data: templates,
    });
  } catch (error) {
    next(error);
  }
};

export const getTemplateByIdController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const templateId = req.params.id as string;
    if (!isValidUuid(templateId)) {
      res.status(400).json({
        success: false,
        message: "Invalid template ID format",
      });
      return;
    }
    const template = await getTemplateById(userId, templateId);

    if (!template) {
      res.status(404).json({
        success: false,
        message: "Template not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: template,
    });
  } catch (error) {
    next(error);
  }
};

export const createTemplateController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const parsed = createTemplateValidator.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid template input",
        errors: parsed.error.issues,
      });
      return;
    }

    const template = await createCustomTemplate(userId, parsed.data);

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "TEMPLATE_CREATED",
      entityType: "AutomationTemplate",
      entityId: template.id,
      metadata: { name: template.name },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: template,
    });
  } catch (error) {
    next(error);
  }
};

export const updateTemplateController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const templateId = req.params.id as string;
    const parsed = updateTemplateValidator.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid template update",
        errors: parsed.error.issues,
      });
      return;
    }

    const updated = await updateCustomTemplate(userId, templateId, parsed.data);
    if (!updated) {
      res.status(404).json({
        success: false,
        message: "Template not found or system template cannot be edited directly",
      });
      return;
    }

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "TEMPLATE_UPDATED",
      entityType: "AutomationTemplate",
      entityId: updated.id,
      metadata: { name: updated.name },
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

export const duplicateTemplateController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const templateId = req.params.id as string;
    const duplicated = await duplicateTemplate(userId, templateId);

    if (!duplicated) {
      res.status(404).json({
        success: false,
        message: "Template not found",
      });
      return;
    }

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "TEMPLATE_DUPLICATED",
      entityType: "AutomationTemplate",
      entityId: duplicated.id,
      metadata: { name: duplicated.name },
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: duplicated,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteTemplateController: RequestHandler = async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const templateId = req.params.id as string;

    if (!isValidUuid(templateId)) {
      res.status(400).json({
        success: false,
        message: "Invalid template ID format",
      });
      return;
    }

    const deleted = await deleteCustomTemplate(userId, templateId);

    if (!deleted) {
      res.status(404).json({
        success: false,
        message: "Template not found or cannot delete system template",
      });
      return;
    }

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "TEMPLATE_DELETED",
      entityType: "AutomationTemplate",
      entityId: templateId,
      ipAddress: req.ip,
    });

    res.status(200).json({
      success: true,
      message: "Template deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const cloneTemplateController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid template ID" });
      return;
    }

    const instagramAccountId =
      typeof req.body?.instagramAccountId === "string"
        ? req.body.instagramAccountId
        : undefined;
    const name = typeof req.body?.name === "string" ? req.body.name : undefined;

    const created = await cloneTemplateToAutomation(
      req.user!.id,
      req.params.id as string,
      { instagramAccountId, name }
    );

    if (!created) {
      res.status(404).json({ success: false, message: "Template not found" });
      return;
    }

    recordAuditLog({
      workspaceOwnerId: getWorkspaceOwnerId(req),
      actorUserId: req.user!.id,
      actorRole: getWorkspaceRole(req),
      action: "TEMPLATE_APPLIED",
      entityType: "Automation",
      entityId: created.id,
      metadata: { templateId: req.params.id },
      ipAddress: req.ip,
    });

    res.status(201).json({ success: true, data: created });
  } catch (err) {
    if (err instanceof Error && err.message.includes("Instagram account")) {
      res.status(400).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};
