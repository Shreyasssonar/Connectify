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
import {
  startGuestScreenShare,
  stopGuestScreenShare,
} from "../controllers/meetingModeration.controller.js";
import {
  deleteGuestMeetingChat,
  editGuestMeetingChat,
  getGuestMeetingChat,
  sendGuestMeetingChat,
} from "../controllers/meetingChat.controller.js";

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
router.post("/session/screen-share/start", startGuestScreenShare);
router.post("/session/screen-share/stop", stopGuestScreenShare);

router.get("/session/chat", getGuestMeetingChat);
router.post("/session/chat", sendGuestMeetingChat);
router.patch("/session/chat/:messageId", editGuestMeetingChat);
router.delete("/session/chat/:messageId", deleteGuestMeetingChat);

export default router;
