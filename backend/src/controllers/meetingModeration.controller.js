import prisma from "../lib/prisma.js";
import { isValidId } from "../lib/id.js";
import { computeEffectiveGuestPermissions } from "../lib/guestAuth.js";
import { getGuestPersonalRoom, getMeetingGuestRoom } from "../lib/guestSignaling.js";
import { hasLiveKitConfig, updateLiveKitParticipantPermissions } from "../lib/livekit.js";
import { buildGuestLiveKitIdentity, buildUserLiveKitIdentity } from "../lib/livekitToken.js";
import { getUserRoom, io } from "../lib/socket.js";
import { computeEffectiveUserPermissions } from "./livekit.controller.js";

async function emitToAllMeetingSockets(meetingId, event, payload) {
  const participants = await prisma.meetingParticipant.findMany({
    where: { meetingId, status: { not: "REMOVED" } },
    select: { userId: true },
  });

  const rooms = [
    ...participants.map((p) => getUserRoom(p.userId)),
    getMeetingGuestRoom(meetingId),
  ];

  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

async function requireModerator(meetingId, userId) {
  if (!isValidId(meetingId)) {
    return { errorStatus: 400, errorMessage: "Invalid meeting ID" };
  }

  const [meeting, participant] = await Promise.all([
    prisma.meeting.findUnique({ where: { id: meetingId } }),
    prisma.meetingParticipant.findFirst({
      where: { meetingId, userId, status: { not: "REMOVED" } },
    }),
  ]);

  if (!meeting) return { errorStatus: 404, errorMessage: "Meeting not found" };
  if (!participant) return { errorStatus: 403, errorMessage: "Access denied" };

  if (participant.role === "HOST") {
    return { meeting, participant };
  }
  if (participant.role === "CO_HOST" && meeting.settings?.allowCoHostsToModerate !== false) {
    return { meeting, participant };
  }

  return { errorStatus: 403, errorMessage: "Only host or authorized co-host can moderate" };
}

export async function lockMeeting(req, res) {
  return setMeetingLockState(req, res, true);
}

export async function unlockMeeting(req, res) {
  return setMeetingLockState(req, res, false);
}

async function setMeetingLockState(req, res, locked) {
  try {
    const { meetingId } = req.params;
    const actorId = String(req.user._id);
    const { errorStatus, errorMessage } = await requireModerator(meetingId, actorId);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    await prisma.$transaction([
      prisma.meeting.update({
        where: { id: meetingId },
        data: { isLocked: locked },
      }),
      prisma.meetingAuditLog.create({
        data: {
          meetingId,
          action: locked ? "LOCKED" : "UNLOCKED",
          actorId,
        },
      }),
    ]);

    const eventName = locked ? "meeting:locked" : "meeting:unlocked";
    await emitToAllMeetingSockets(meetingId, eventName, {
      meetingId: String(meetingId),
      isLocked: locked,
    });

    return res.status(200).json({ meetingId: String(meetingId), isLocked: locked });
  } catch (error) {
    console.error("Error in setMeetingLockState:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateMeetingSettings(req, res) {
  try {
    const { meetingId } = req.params;
    const { meeting, participant, errorStatus, errorMessage } = await requireModerator(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    if (participant.role !== "HOST" && req.body?.allowCoHostsToModerate !== undefined) {
      return res.status(403).json({ message: "Only the host can change co-host permissions" });
    }

    const booleanKeys = [
      "allowParticipantScreenShare",
      "allowSimultaneousScreenShare",
      "allowParticipantChat",
      "allowParticipantMicrophones",
      "allowParticipantCameras",
      "allowCoHostsToModerate",
      "allowGuestJoining",
      "requireHostApproval",
      "allowGuestChat",
      "allowGuestMicrophone",
      "allowGuestCamera",
      "allowGuestScreenSharing",
    ];

    const incoming = req.body || {};
    const nextSettings = { ...(meeting.settings || {}) };
    for (const key of booleanKeys) {
      if (incoming[key] !== undefined) {
        nextSettings[key] = Boolean(incoming[key]);
      }
    }

    const updatedMeeting = await prisma.meeting.update({
      where: { id: meetingId },
      data: { settings: nextSettings },
    });

    if (updatedMeeting.livekitRoomName && hasLiveKitConfig()) {
      const [activeUsers, activeGuests] = await Promise.all([
        prisma.meetingParticipant.findMany({ where: { meetingId, status: "JOINED" } }),
        prisma.guestParticipant.findMany({
          where: { meetingId, status: { in: ["ADMITTED", "JOINED"] } },
        }),
      ]);

      await Promise.all([
        ...activeUsers.map((u) =>
          updateLiveKitParticipantPermissions(
            updatedMeeting.livekitRoomName,
            buildUserLiveKitIdentity(u.userId),
            computeEffectiveUserPermissions(updatedMeeting, u),
          ).catch(() => {}),
        ),
        ...activeGuests.map((g) =>
          updateLiveKitParticipantPermissions(
            updatedMeeting.livekitRoomName,
            buildGuestLiveKitIdentity(g.guestId),
            computeEffectiveGuestPermissions(updatedMeeting, g),
          ).catch(() => {}),
        ),
      ]);
    }

    await emitToAllMeetingSockets(meetingId, "meeting:settings-updated", {
      meetingId: String(meetingId),
      settings: updatedMeeting.settings,
    });

    return res.status(200).json({ settings: updatedMeeting.settings });
  } catch (error) {
    console.error("Error in updateMeetingSettings:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function muteParticipant(req, res) {
  try {
    const { meetingId, participantId } = req.params;
    const mode = req.body?.mode === "RESTRICT" ? "RESTRICT" : "REQUEST";
    const mediaType = req.body?.mediaType === "CAMERA" ? "CAMERA" : "MICROPHONE";

    const { meeting, errorStatus, errorMessage } = await requireModerator(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    const guest = await prisma.guestParticipant.findFirst({
      where: { meetingId, guestId: participantId },
    });
    if (guest) {
      let updatedGuest = guest;
      if (mode === "RESTRICT") {
        const nextPermissions = { ...(guest.permissions || {}) };
        if (mediaType === "MICROPHONE") nextPermissions.canUseMicrophone = false;
        else nextPermissions.canUseCamera = false;

        updatedGuest = await prisma.guestParticipant.update({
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
      }

      io.to(getGuestPersonalRoom(guest.guestId)).emit("meeting:participant-muted", {
        meetingId: String(meetingId),
        participantId: guest.guestId,
        mode,
        mediaType,
      });

      return res.status(200).json({ participantId, mode, mediaType });
    }

    if (isValidId(participantId)) {
      const target = await prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: participantId },
      });
      if (!target || target.status === "REMOVED") {
        return res.status(404).json({ message: "Participant not found" });
      }
      if (target.role === "HOST") {
        return res.status(403).json({ message: "Cannot mute or restrict the meeting host" });
      }

      if (mode === "RESTRICT" && meeting.livekitRoomName && hasLiveKitConfig()) {
        const basePerms = computeEffectiveUserPermissions(meeting, target);
        if (mediaType === "MICROPHONE") basePerms.canUseMicrophone = false;
        else basePerms.canUseCamera = false;

        await updateLiveKitParticipantPermissions(
          meeting.livekitRoomName,
          buildUserLiveKitIdentity(participantId),
          basePerms,
        );
      }

      io.to(getUserRoom(participantId)).emit("meeting:participant-muted", {
        meetingId: String(meetingId),
        participantId: String(participantId),
        mode,
        mediaType,
      });

      return res.status(200).json({ participantId, mode, mediaType });
    }

    return res.status(404).json({ message: "Participant not found" });
  } catch (error) {
    console.error("Error in muteParticipant:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function admitAllWaitingGuests(req, res) {
  try {
    const { meetingId } = req.params;
    const { meeting, errorStatus, errorMessage } = await requireModerator(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    if (meeting.isLocked) {
      return res.status(403).json({ message: "Unlock the meeting before admitting guests" });
    }

    const waitingGuests = await prisma.guestParticipant.findMany({
      where: { meetingId, status: "WAITING" },
    });
    if (waitingGuests.length === 0) {
      return res.status(200).json({ admittedCount: 0 });
    }

    const activeCount = await prisma.guestParticipant.count({
      where: { meetingId, status: { in: ["ADMITTED", "JOINED"] } },
    });
    const maxGuests = meeting.settings?.maxGuests ?? 50;
    const availableSlots = Math.max(0, maxGuests - activeCount);
    const toAdmit = waitingGuests.slice(0, availableSlots);

    const now = new Date();
    const effective = computeEffectiveGuestPermissions(meeting);

    await Promise.all(
      toAdmit.map(async (g) => {
        const updated = await prisma.guestParticipant.update({
          where: { id: g.id },
          data: { status: "ADMITTED", joinedAt: g.joinedAt || now },
        });
        io.to(getGuestPersonalRoom(g.guestId)).emit("guest:admitted", {
          meetingId: String(meetingId),
          guestId: g.guestId,
          status: "ADMITTED",
          permissions: computeEffectiveGuestPermissions(meeting, updated),
        });
      }),
    );

    await emitToAllMeetingSockets(meetingId, "meeting:waiting-room-updated", {
      meetingId: String(meetingId),
      admittedCount: toAdmit.length,
      permissions: effective,
    });

    return res.status(200).json({ admittedCount: toAdmit.length });
  } catch (error) {
    console.error("Error in admitAllWaitingGuests:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function clearActiveScreenShareIfOwned(meeting, identity) {
  if (!meeting || !identity) return;
  const meetingId = meeting._id || meeting.id;
  if (meeting.activeScreenShare?.identity !== identity) return;

  await prisma.meeting.update({
    where: { id: meetingId },
    data: { activeScreenShare: { identity: null, displayName: "", startedAt: null } },
  });
  await emitToAllMeetingSockets(meetingId, "meeting:screen-share-stopped", {
    meetingId: String(meetingId),
    identity,
  });
}

async function claimScreenShareSlot(meeting, identity, displayName) {
  const meetingId = meeting._id || meeting.id;
  const allowSimultaneous = Boolean(meeting.settings?.allowSimultaneousScreenShare);

  if (!allowSimultaneous) {
    const currentId = meeting.activeScreenShare?.identity;
    if (currentId && currentId !== identity) {
      return null;
    }
  }

  return prisma.meeting.update({
    where: { id: meetingId },
    data: {
      activeScreenShare: {
        identity,
        displayName,
        startedAt: new Date().toISOString(),
      },
    },
  });
}

export async function startUserScreenShare(req, res) {
  try {
    const { meetingId } = req.params;
    const user = req.user;
    const userId = String(user._id);
    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId, status: { not: "REMOVED" } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Not authorized" });
    if (!["SCHEDULED", "LIVE"].includes(meeting.status)) {
      return res.status(410).json({ message: "Meeting is no longer active" });
    }

    const perms = computeEffectiveUserPermissions(meeting, participant);
    if (!perms.canShareScreen) {
      return res.status(403).json({ message: "Screen sharing is disabled by the host" });
    }

    const identity = buildUserLiveKitIdentity(userId);
    const updated = await claimScreenShareSlot(meeting, identity, user.fullName);

    if (!updated) {
      return res.status(409).json({
        message: `${meeting.activeScreenShare?.displayName || "Another participant"} is already sharing their screen`,
      });
    }

    await emitToAllMeetingSockets(meetingId, "meeting:screen-share-started", {
      meetingId: String(meetingId),
      identity,
      displayName: user.fullName,
    });

    return res.status(200).json({ activeScreenShare: updated.activeScreenShare });
  } catch (error) {
    console.error("Error in startUserScreenShare:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function stopUserScreenShare(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = String(req.user._id);
    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId, status: { not: "REMOVED" } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Not authorized" });

    const identity = buildUserLiveKitIdentity(userId);
    const isModerator = participant.role === "HOST" || participant.role === "CO_HOST";
    if (
      meeting.activeScreenShare?.identity &&
      meeting.activeScreenShare.identity !== identity &&
      !isModerator
    ) {
      return res.status(403).json({ message: "Cannot stop another participant's screen share" });
    }

    await prisma.meeting.update({
      where: { id: meetingId },
      data: { activeScreenShare: { identity: null, displayName: "", startedAt: null } },
    });

    await emitToAllMeetingSockets(meetingId, "meeting:screen-share-stopped", {
      meetingId: String(meetingId),
      identity,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Error in stopUserScreenShare:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function startGuestScreenShare(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    const perms = computeEffectiveGuestPermissions(meeting, guest);
    if (!perms.canShareScreen) {
      return res.status(403).json({ message: "Screen sharing is not permitted for guests" });
    }

    const identity = buildGuestLiveKitIdentity(guest.guestId);
    const updated = await claimScreenShareSlot(meeting, identity, guest.displayName);

    if (!updated) {
      return res.status(409).json({
        message: `${meeting.activeScreenShare?.displayName || "Another participant"} is already sharing their screen`,
      });
    }

    await emitToAllMeetingSockets(meetingId, "meeting:screen-share-started", {
      meetingId: String(meetingId),
      identity,
      displayName: guest.displayName,
    });

    return res.status(200).json({ activeScreenShare: updated.activeScreenShare });
  } catch (error) {
    console.error("Error in startGuestScreenShare:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function stopGuestScreenShare(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    const identity = buildGuestLiveKitIdentity(guest.guestId);
    if (meeting.activeScreenShare?.identity === identity) {
      await prisma.meeting.update({
        where: { id: meetingId },
        data: { activeScreenShare: { identity: null, displayName: "", startedAt: null } },
      });
    }

    await emitToAllMeetingSockets(meetingId, "meeting:screen-share-stopped", {
      meetingId: String(meetingId),
      identity,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Error in stopGuestScreenShare:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
