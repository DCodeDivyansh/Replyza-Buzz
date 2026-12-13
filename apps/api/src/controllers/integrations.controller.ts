import type { RequestHandler } from "express";
import { z } from "zod";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  VALID_API_SCOPES,
} from "../services/api-key.service";
import {
  createOutboundWebhook,
  deleteOutboundWebhook,
  listOutboundWebhooks,
  listWebhookDeliveries,
  sendTestOutboundWebhook,
  updateOutboundWebhook,
  VALID_WEBHOOK_EVENTS,
} from "../services/webhook-outbound.service";
import { getWorkspaceOwnerId, getWorkspaceRole } from "../middleware/rbac.middleware";
import { ProductError } from "../services/product.service";
import { isValidUuid } from "../utils/uuid";

const createApiKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(VALID_API_SCOPES)).min(1),
});

const createWebhookSchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().trim().url(),
  events: z.array(z.enum(VALID_WEBHOOK_EVENTS)).min(1),
});

const updateWebhookSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  url: z.string().trim().url().optional(),
  events: z.array(z.enum(VALID_WEBHOOK_EVENTS)).min(1).optional(),
  isActive: z.boolean().optional(),
});

export const listApiKeysController: RequestHandler = async (req, res, next) => {
  try {
    const data = await listApiKeys(getWorkspaceOwnerId(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createApiKeyController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = createApiKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid API key payload",
      });
      return;
    }

    const result = await createApiKey(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      parsed.data
    );
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const revokeApiKeyController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid API key ID" });
      return;
    }
    const revoked = await revokeApiKey(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string
    );
    if (!revoked) {
      res.status(404).json({ success: false, message: "API key not found" });
      return;
    }
    res.status(200).json({ success: true, data: revoked });
  } catch (err) {
    next(err);
  }
};

export const listWebhooksController: RequestHandler = async (req, res, next) => {
  try {
    const data = await listOutboundWebhooks(getWorkspaceOwnerId(req));
    res.status(200).json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

export const createWebhookController: RequestHandler = async (req, res, next) => {
  try {
    const parsed = createWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid webhook payload",
      });
      return;
    }
    const result = await createOutboundWebhook(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      parsed.data
    );
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    if (err instanceof ProductError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const updateWebhookController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid webhook ID" });
      return;
    }
    const parsed = updateWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid webhook update",
      });
      return;
    }
    const updated = await updateOutboundWebhook(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string,
      parsed.data
    );
    if (!updated) {
      res.status(404).json({ success: false, message: "Webhook not found" });
      return;
    }
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    if (err instanceof ProductError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    next(err);
  }
};

export const deleteWebhookController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid webhook ID" });
      return;
    }
    const ok = await deleteOutboundWebhook(
      getWorkspaceOwnerId(req),
      req.user!.id,
      getWorkspaceRole(req),
      req.params.id as string
    );
    if (!ok) {
      res.status(404).json({ success: false, message: "Webhook not found" });
      return;
    }
    res.status(200).json({ success: true, data: { deleted: true } });
  } catch (err) {
    next(err);
  }
};

export const listWebhookDeliveriesController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid webhook ID" });
      return;
    }
    const deliveries = await listWebhookDeliveries(
      getWorkspaceOwnerId(req),
      req.params.id as string
    );
    if (!deliveries) {
      res.status(404).json({ success: false, message: "Webhook not found" });
      return;
    }
    res.status(200).json({ success: true, data: deliveries });
  } catch (err) {
    next(err);
  }
};

export const testWebhookController: RequestHandler = async (req, res, next) => {
  try {
    if (!isValidUuid(req.params.id)) {
      res.status(400).json({ success: false, message: "Invalid webhook ID" });
      return;
    }
    const delivery = await sendTestOutboundWebhook(
      getWorkspaceOwnerId(req),
      req.params.id as string
    );
    if (!delivery) {
      res.status(404).json({ success: false, message: "Webhook not found" });
      return;
    }
    res.status(202).json({ success: true, data: delivery });
  } catch (err) {
    next(err);
  }
};
