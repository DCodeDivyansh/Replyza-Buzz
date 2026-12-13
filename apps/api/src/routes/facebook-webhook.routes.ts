import { Router } from "express";
import {
  receiveFacebookWebhookController,
  verifyFacebookWebhookController,
} from "../controllers/facebook-webhook.controller";

const router = Router();

router.get("/facebook", verifyFacebookWebhookController);
router.post("/facebook", receiveFacebookWebhookController);

export default router;
