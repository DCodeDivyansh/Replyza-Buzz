import { Router } from "express";
import { authenticate } from "../middleware/auth.middleware";
import { requirePermission } from "../middleware/rbac.middleware";
import {
  acceptInviteController,
  createInviteController,
  listTeamController,
  listWorkspacesController,
  removeMemberController,
  revokeInviteController,
  updateMemberRoleController,
} from "../controllers/team.controller";

const router = Router();

router.use(authenticate);

router.get("/workspaces", listWorkspacesController);
router.post("/invites/accept", acceptInviteController);

router.get("/members", requirePermission("settings:team"), listTeamController);
router.post("/invites", requirePermission("settings:team"), createInviteController);
router.patch("/members/:id/role", requirePermission("settings:team"), updateMemberRoleController);
router.delete("/members/:id", requirePermission("settings:team"), removeMemberController);
router.delete("/invites/:id", requirePermission("settings:team"), revokeInviteController);

export default router;
