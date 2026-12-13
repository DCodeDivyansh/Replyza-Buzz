import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requireSuperAdmin } from "../middleware/super-admin.middleware";
import {
  adminLoginsController,
  adminOverviewController,
  adminTrafficController,
  adminUsersController,
} from "../controllers/admin.controller";

const router = Router();

router.use(authenticate, requireSuperAdmin);

router.get("/overview", adminOverviewController);
router.get("/traffic", adminTrafficController);
router.get("/users", adminUsersController);
router.get("/logins", adminLoginsController);

export default router;
