import type { RequestHandler } from "express";
import { env } from "../config/env";
import { verifyMetaSignature } from "../utils/meta-signature";
import { processFacebookWebhookPayload } from "../services/facebook-webhook.service";
import { logger } from "../utils/logger";

export const verifyFacebookWebhookController: RequestHandler = (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === env.META_WEBHOOK_VERIFY_TOKEN) {
    res.status(200).send(typeof challenge === "string" ? challenge : "");
    return;
  }

  res.status(403).send("Forbidden");
};

export const receiveFacebookWebhookController: RequestHandler = async (req, res) => {
  const signature = req.header("x-hub-signature-256");
  const rawBody = req.rawBody;

  if (!rawBody || !verifyMetaSignature(rawBody, signature, env.META_APP_SECRET)) {
    res.status(401).json({ success: false, message: "Invalid signature" });
    return;
  }

  res.status(200).send("EVENT_RECEIVED");

  try {
    await processFacebookWebhookPayload(req.body ?? {});
  } catch (err) {
    logger.error({ err }, "Failed to process Facebook webhook payload");
  }
};
