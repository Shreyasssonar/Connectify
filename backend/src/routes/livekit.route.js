import express from "express";
import {
  disconnectParticipantFromRoom,
  generateUserLiveKitToken,
  updateParticipantMediaPermissions,
} from "../controllers/livekit.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.post("/:meetingId/livekit-token", generateUserLiveKitToken);
router.post(
  "/:meetingId/participants/:participantId/media-permissions",
  updateParticipantMediaPermissions,
);
router.post(
  "/:meetingId/participants/:participantId/disconnect",
  disconnectParticipantFromRoom,
);

export default router;
