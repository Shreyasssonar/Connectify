import express from "express";
import {
  acceptMeetingInvitation,
  cancelMeeting,
  createInstantMeeting,
  createScheduledMeeting,
  declineMeetingInvitation,
  endMeeting,
  getMeetingAttendance,
  getMeetingById,
  getMeetingHistory,
  getMeetingParticipants,
  getMeetings,
  inviteParticipants,
  joinMeeting,
  leaveMeeting,
  removeParticipant,
  updateMeeting,
  updateParticipantRole,
  validateJoinByCode,
} from "../controllers/meeting.controller.js";
import {
  admitGuest,
  blockGuest,
  createGuestInvitationLink,
  denyGuest,
  getGuestInvitationLinks,
  getMeetingGuests,
  removeGuest,
  revokeGuestInvitationLink,
  updateGuestSettings,
} from "../controllers/guestMeeting.controller.js";
import {
  admitAllWaitingGuests,
  lockMeeting,
  muteParticipant,
  startUserScreenShare,
  stopUserScreenShare,
  unlockMeeting,
  updateMeetingSettings,
} from "../controllers/meetingModeration.controller.js";
import {
  deleteUserMeetingChat,
  editUserMeetingChat,
  getUserMeetingChat,
  sendUserMeetingChat,
} from "../controllers/meetingChat.controller.js";
import { protectRoute } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protectRoute);

router.post("/instant", createInstantMeeting);
router.post("/", createScheduledMeeting);
router.get("/", getMeetings);
router.get("/history", getMeetingHistory);
router.get("/join/:meetingCode", validateJoinByCode);

router.get("/:meetingId", getMeetingById);
router.patch("/:meetingId", updateMeeting);
router.delete("/:meetingId", cancelMeeting);

router.post("/:meetingId/invitations", inviteParticipants);
router.get("/:meetingId/participants", getMeetingParticipants);
router.patch("/:meetingId/participants/:userId/role", updateParticipantRole);
router.delete("/:meetingId/participants/:userId", removeParticipant);

router.post("/:meetingId/accept", acceptMeetingInvitation);
router.post("/:meetingId/decline", declineMeetingInvitation);
router.post("/:meetingId/join", joinMeeting);
router.post("/:meetingId/leave", leaveMeeting);

router.post("/:meetingId/end", endMeeting);
router.post("/:meetingId/cancel", cancelMeeting);
router.get("/:meetingId/attendance", getMeetingAttendance);

router.post("/:meetingId/guest-invitations", createGuestInvitationLink);
router.get("/:meetingId/guest-invitations", getGuestInvitationLinks);
router.delete("/:meetingId/guest-invitations/:invitationId", revokeGuestInvitationLink);

router.get("/:meetingId/guests", getMeetingGuests);
router.post("/:meetingId/guests/:guestId/admit", admitGuest);
router.post("/:meetingId/guests/:guestId/deny", denyGuest);
router.post("/:meetingId/guests/:guestId/remove", removeGuest);
router.post("/:meetingId/guests/:guestId/block", blockGuest);
router.post("/:meetingId/guests/admit-all", admitAllWaitingGuests);
router.patch("/:meetingId/guest-settings", updateGuestSettings);

router.post("/:meetingId/lock", lockMeeting);
router.post("/:meetingId/unlock", unlockMeeting);
router.patch("/:meetingId/settings", updateMeetingSettings);
router.post("/:meetingId/participants/:participantId/mute", muteParticipant);

router.post("/:meetingId/screen-share/start", startUserScreenShare);
router.post("/:meetingId/screen-share/stop", stopUserScreenShare);

router.get("/:meetingId/chat", getUserMeetingChat);
router.post("/:meetingId/chat", sendUserMeetingChat);
router.patch("/:meetingId/chat/:messageId", editUserMeetingChat);
router.delete("/:meetingId/chat/:messageId", deleteUserMeetingChat);

export default router;
