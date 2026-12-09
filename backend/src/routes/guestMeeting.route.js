import express from "express";
import {
  getGuestSession,
  getGuestSessionParticipants,
  heartbeatGuestSession,
  joinAsGuest,
  leaveGuestSession,
  refreshGuestSession,
  validateGuestInvitation,
} from "../controllers/guestMeeting.controller.js";
import { protectGuestRoute } from "../lib/guestAuth.js";
import { generateGuestLiveKitToken } from "../controllers/livekit.controller.js";

const router = express.Router();

router.get("/invitations/:token", validateGuestInvitation);
router.post("/:token/join", joinAsGuest);

router.use(protectGuestRoute);

router.get("/session", getGuestSession);
router.get("/session/participants", getGuestSessionParticipants);
router.post("/session/refresh", refreshGuestSession);
router.post("/session/leave", leaveGuestSession);
router.post("/session/heartbeat", heartbeatGuestSession);
router.post("/session/livekit-token", generateGuestLiveKitToken);

export default router;
