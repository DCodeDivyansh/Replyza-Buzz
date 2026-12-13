import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  createApiKeyController,
  createWebhookController,
  deleteWebhookController,
  listApiKeysController,
  listWebhookDeliveriesController,
  listWebhooksController,
  revokeApiKeyController,
  testWebhookController,
  updateWebhookController,
} from "../controllers/integrations.controller";

const router = Router();

router.use(authenticate);
router.use(requirePermission("integrations:manage"));

router.get("/api-keys", listApiKeysController);
router.post("/api-keys", createApiKeyController);
router.delete("/api-keys/:id", revokeApiKeyController);

router.get("/webhooks", listWebhooksController);
router.post("/webhooks", createWebhookController);
router.patch("/webhooks/:id", updateWebhookController);
router.delete("/webhooks/:id", deleteWebhookController);
router.get("/webhooks/:id/deliveries", listWebhookDeliveriesController);
router.post("/webhooks/:id/test", testWebhookController);

export default router;
