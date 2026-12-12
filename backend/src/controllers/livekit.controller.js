import prisma from "../lib/prisma.js";
import { isValidId } from "../lib/id.js";
import { computeEffectiveGuestPermissions } from "../lib/guestAuth.js";
import { disconnectGuestSockets, getGuestPersonalRoom } from "../lib/guestSignaling.js";
import {
  disconnectLiveKitParticipant,
  ensureMeetingLiveKitRoom,
  getLiveKitConfig,
  hasLiveKitConfig,
  updateLiveKitParticipantPermissions,
} from "../lib/livekit.js";
import {
  LIVEKIT_TOKEN_TTL_SECONDS,
  buildGuestLiveKitIdentity,
  buildUserLiveKitIdentity,
  createLiveKitParticipantToken,
} from "../lib/livekitToken.js";
import { io } from "../lib/socket.js";
import { clearActiveScreenShareIfOwned } from "./meetingModeration.controller.js";

export function computeEffectiveUserPermissions(meeting, participant) {
  const isModerator = participant?.role === "HOST" || participant?.role === "CO_HOST";
  if (isModerator) {
    return {
      canUseMicrophone: true,
      canUseCamera: true,
      canShareScreen: true,
      canChat: true,
    };
  }
  const settings = meeting?.settings || {};
  return {
    canUseMicrophone: settings.allowParticipantMicrophones !== false,
    canUseCamera: settings.allowParticipantCameras !== false,
    canShareScreen: settings.allowParticipantScreenShare !== false,
    canChat: settings.allowParticipantChat !== false,
  };
}

function isMeetingJoinableNow(meeting) {
  if (!meeting) return false;
  if (meeting.status === "LIVE") return true;
  if (meeting.status !== "SCHEDULED") return false;
  if (!meeting.scheduledStartAt) return true;
  const earlyMs = (meeting.settings?.allowEarlyJoinMinutes ?? 15) * 60_000;
  return Date.now() >= new Date(meeting.scheduledStartAt).getTime() - earlyMs;
}

export async function generateUserLiveKitToken(req, res) {
  try {
    if (!hasLiveKitConfig()) {
      return res.status(503).json({ message: "LiveKit media server is not configured" });
    }

    const { meetingId } = req.params;
    const user = req.user;
    const userId = String(user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({ where: { meetingId, userId } }),
    ]);

    if (!meeting) {
      return res.status(404).json({ message: "Meeting not found" });
    }
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(410).json({ message: `Meeting has ${meeting.status.toLowerCase()}` });
    }
    if (!isMeetingJoinableNow(meeting)) {
      return res.status(403).json({ message: "Meeting is not open for joining yet" });
    }
    if (!participant || participant.status === "REMOVED" || participant.status === "DECLINED") {
      return res.status(403).json({ message: "Not authorized to join this meeting" });
    }
    if (meeting.isLocked && participant.status !== "JOINED" && participant.role === "PARTICIPANT") {
      return res.status(403).json({ message: "Meeting is locked by the host" });
    }

    const roomName = await ensureMeetingLiveKitRoom(meeting);
    const identity = buildUserLiveKitIdentity(userId);
    const permissions = computeEffectiveUserPermissions(meeting, participant);

    const token = await createLiveKitParticipantToken({
      roomName,
      identity,
      name: user.fullName,
      role: participant.role,
      isGuest: false,
      permissions,
    });

    const { url } = getLiveKitConfig();
    return res.status(200).json({
      token,
      url,
      roomName,
      identity,
      permissions,
      expiresInSeconds: LIVEKIT_TOKEN_TTL_SECONDS,
    });
  } catch (error) {
    console.error("Error in generateUserLiveKitToken:", error.message);
    return res.status(500).json({ message: "Failed to generate LiveKit token" });
  }
}

export async function generateGuestLiveKitToken(req, res) {
  try {
    if (!hasLiveKitConfig()) {
      return res.status(503).json({ message: "LiveKit media server is not configured" });
    }

    const { guest, meeting } = req;

    if (guest.status !== "ADMITTED" && guest.status !== "JOINED") {
      return res.status(403).json({ message: "Guest has not been admitted to the meeting" });
    }
    if (meeting.isLocked && guest.status !== "JOINED") {
      return res.status(403).json({ message: "Meeting is locked by the host" });
    }
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(410).json({ message: `Meeting has ${meeting.status.toLowerCase()}` });
    }
    if (!isMeetingJoinableNow(meeting)) {
      return res.status(403).json({ message: "Meeting is not open for joining yet" });
    }

    const roomName = await ensureMeetingLiveKitRoom(meeting);
    const identity = buildGuestLiveKitIdentity(guest.guestId);
    const permissions = computeEffectiveGuestPermissions(meeting, guest);

    const token = await createLiveKitParticipantToken({
      roomName,
      identity,
      name: guest.displayName,
      role: "GUEST",
      isGuest: true,
      permissions,
    });

    const { url } = getLiveKitConfig();
    return res.status(200).json({
      token,
      url,
      roomName,
      identity,
      permissions,
      expiresInSeconds: LIVEKIT_TOKEN_TTL_SECONDS,
    });
  } catch (error) {
    console.error("Error in generateGuestLiveKitToken:", error.message);
    return res.status(500).json({ message: "Failed to generate guest LiveKit token" });
  }
}

export async function updateParticipantMediaPermissions(req, res) {
  try {
    const { meetingId, participantId } = req.params;
    const actorId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, actorParticipant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: actorId, status: { not: "REMOVED" } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (
      !actorParticipant ||
      (actorParticipant.role !== "HOST" && actorParticipant.role !== "CO_HOST")
    ) {
      return res.status(403).json({ message: "Only host or co-host can update media permissions" });
    }

    const guest = await prisma.guestParticipant.findFirst({
      where: { meetingId, guestId: participantId },
    });
    if (guest) {
      const nextPermissions = { ...(guest.permissions || {}) };
      if (req.body?.canUseMicrophone !== undefined) {
        nextPermissions.canUseMicrophone = Boolean(req.body.canUseMicrophone);
      }
      if (req.body?.canUseCamera !== undefined) {
        nextPermissions.canUseCamera = Boolean(req.body.canUseCamera);
      }
      if (req.body?.canShareScreen !== undefined) {
        nextPermissions.canShareScreen = Boolean(req.body.canShareScreen);
      }
      if (req.body?.canChat !== undefined) {
        nextPermissions.canChat = Boolean(req.body.canChat);
      }

      const updatedGuest = await prisma.guestParticipant.update({
        where: { id: guest.id },
        data: { permissions: nextPermissions },
      });

      const effective = computeEffectiveGuestPermissions(meeting, updatedGuest);
      if (meeting.livekitRoomName && hasLiveKitConfig()) {
        await updateLiveKitParticipantPermissions(
          meeting.livekitRoomName,
          buildGuestLiveKitIdentity(guest.guestId),
          effective,
        );
      }

      io.to(getGuestPersonalRoom(guest.guestId)).emit("guest:permission-updated", {
        meetingId: String(meetingId),
        permissions: effective,
      });

      return res.status(200).json({ participantId, permissions: effective });
    }

    return res.status(404).json({ message: "Target participant not found" });
  } catch (error) {
    console.error("Error in updateParticipantMediaPermissions:", error.message);
    return res.status(500).json({ message: "Failed to update media permissions" });
  }
}

export async function disconnectParticipantFromRoom(req, res) {
  try {
    const { meetingId, participantId } = req.params;
    const actorId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, actorParticipant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: actorId, status: { not: "REMOVED" } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (
      !actorParticipant ||
      (actorParticipant.role !== "HOST" && actorParticipant.role !== "CO_HOST")
    ) {
      return res.status(403).json({ message: "Only host or co-host can disconnect participants" });
    }

    const guest = await prisma.guestParticipant.findFirst({
      where: { meetingId, guestId: participantId },
    });
    if (guest) {
      await prisma.guestParticipant.update({
        where: { id: guest.id },
        data: {
          status: "REMOVED",
          removedAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      });

      const guestIdentity = buildGuestLiveKitIdentity(guest.guestId);
      if (meeting.livekitRoomName) {
        await disconnectLiveKitParticipant(meeting.livekitRoomName, guestIdentity);
      }
      await clearActiveScreenShareIfOwned(meeting, guestIdentity);
      disconnectGuestSockets(io, guest.guestId, "guest:removed", {
        meetingId: String(meetingId),
        guestId: guest.guestId,
      });
      return res.status(200).json({ message: "Guest disconnected from meeting" });
    }

    if (isValidId(participantId)) {
      const target = await prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: participantId },
      });
      if (!target) return res.status(404).json({ message: "Participant not found" });
      if (target.role === "HOST") {
        return res.status(403).json({ message: "Cannot disconnect the host" });
      }
      await prisma.meetingParticipant.update({
        where: { id: target.id },
        data: { status: "REMOVED", leftAt: new Date() },
      });

      const userIdentity = buildUserLiveKitIdentity(participantId);
      if (meeting.livekitRoomName) {
        await disconnectLiveKitParticipant(meeting.livekitRoomName, userIdentity);
      }
      await clearActiveScreenShareIfOwned(meeting, userIdentity);
      return res.status(200).json({ message: "Participant disconnected from meeting" });
    }

    return res.status(404).json({ message: "Participant not found" });
  } catch (error) {
    console.error("Error in disconnectParticipantFromRoom:", error.message);
    return res.status(500).json({ message: "Failed to disconnect participant" });
  }
}
