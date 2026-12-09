import express from "express";
import {
  getInvitationPreview,
  joinGroupViaInvitation,
} from "../controllers/groupInvitation.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/:token", getInvitationPreview);
router.post("/:token/join", protectRoute, joinGroupViaInvitation);

export default router;
