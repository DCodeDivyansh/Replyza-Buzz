import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  deleteFacebookPageController,
  facebookOAuthCallbackController,
  getFacebookPageMediaController,
  listFacebookPagesController,
  startFacebookOAuthController,
} from "../controllers/facebook-account.controller";

const router = Router();

router.get("/oauth/callback", facebookOAuthCallbackController);

router.use(authenticate);

router.get("/oauth/start", requirePermission("settings:team"), startFacebookOAuthController);
router.get("/pages", listFacebookPagesController);
router.delete("/pages/:id", requirePermission("settings:team"), deleteFacebookPageController);
router.get("/pages/:id/media", getFacebookPageMediaController);

export default router;
