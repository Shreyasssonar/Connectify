import GuestParticipant from "../models/guestParticipant.model.js";
import Meeting from "../models/meeting.model.js";
import MeetingParticipant from "../models/meetingParticipant.model.js";
import { computeEffectiveGuestPermissions } from "../lib/guestAuth.js";
import { getGuestPersonalRoom, getMeetingGuestRoom } from "../lib/guestSignaling.js";
import { hasLiveKitConfig, updateLiveKitParticipantPermissions } from "../lib/livekit.js";
import { buildGuestLiveKitIdentity, buildUserLiveKitIdentity } from "../lib/livekitToken.js";
import { getUserRoom, io } from "../lib/socket.js";
import { isValidObjectId } from "./conversation.controller.js";
import { computeEffectiveUserPermissions } from "./livekit.controller.js";

async function emitToAllMeetingSockets(meetingId, event, payload) {
  const participants = await MeetingParticipant.find({
    meetingId,
    status: { $ne: "REMOVED" },
  })
    .select("userId")
    .lean();

  const rooms = [
    ...participants.map((p) => getUserRoom(p.userId)),
    getMeetingGuestRoom(meetingId),
  ];

  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

async function requireModerator(meetingId, userId) {
  if (!isValidObjectId(meetingId)) {
    return { errorStatus: 400, errorMessage: "Invalid meeting ID" };
  }

  const [meeting, participant] = await Promise.all([
    Meeting.findById(meetingId),
    MeetingParticipant.findOne({ meetingId, userId, status: { $ne: "REMOVED" } }),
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
    const { meeting, errorStatus, errorMessage } = await requireModerator(meetingId, req.user._id);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    meeting.isLocked = locked;
    meeting.auditLog.push({
      action: locked ? "LOCKED" : "UNLOCKED",
      actorId: req.user._id,
      at: new Date(),
    });
    await meeting.save();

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
      req.user._id,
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
    for (const key of booleanKeys) {
      if (incoming[key] !== undefined) {
        meeting.settings[key] = Boolean(incoming[key]);
      }
    }

    await meeting.save();

    // Synchronize updated LiveKit permissions to active participants & guests
    if (meeting.livekitRoomName && hasLiveKitConfig()) {
      const [activeUsers, activeGuests] = await Promise.all([
        MeetingParticipant.find({ meetingId, status: "JOINED" }).lean(),
        GuestParticipant.find({ meetingId, status: { $in: ["ADMITTED", "JOINED"] } }).lean(),
      ]);

      await Promise.all([
        ...activeUsers.map((u) =>
          updateLiveKitParticipantPermissions(
            meeting.livekitRoomName,
            buildUserLiveKitIdentity(u.userId),
            computeEffectiveUserPermissions(meeting, u),
          ).catch(() => {}),
        ),
        ...activeGuests.map((g) =>
          updateLiveKitParticipantPermissions(
            meeting.livekitRoomName,
            buildGuestLiveKitIdentity(g.guestId),
            computeEffectiveGuestPermissions(meeting, g),
          ).catch(() => {}),
        ),
      ]);
    }

    await emitToAllMeetingSockets(meetingId, "meeting:settings-updated", {
      meetingId: String(meetingId),
      settings: meeting.settings,
    });

    return res.status(200).json({ settings: meeting.settings });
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

    const { meeting, errorStatus, errorMessage } = await requireModerator(meetingId, req.user._id);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    // Check if target is a GuestParticipant
    const guest = await GuestParticipant.findOne({ meetingId, guestId: participantId });
    if (guest) {
      if (mode === "RESTRICT") {
        if (mediaType === "MICROPHONE") guest.permissions.canUseMicrophone = false;
        else guest.permissions.canUseCamera = false;
        await guest.save();

        const effective = computeEffectiveGuestPermissions(meeting, guest);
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

    if (isValidObjectId(participantId)) {
      const target = await MeetingParticipant.findOne({ meetingId, userId: participantId });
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
    const { meeting, errorStatus, errorMessage } = await requireModerator(meetingId, req.user._id);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    if (meeting.isLocked) {
      return res.status(403).json({ message: "Unlock the meeting before admitting guests" });
    }

    const waitingGuests = await GuestParticipant.find({ meetingId, status: "WAITING" });
    if (waitingGuests.length === 0) {
      return res.status(200).json({ admittedCount: 0 });
    }

    const activeCount = await GuestParticipant.countDocuments({
      meetingId,
      status: { $in: ["ADMITTED", "JOINED"] },
    });
    const maxGuests = meeting.settings?.maxGuests ?? 50;
    const availableSlots = Math.max(0, maxGuests - activeCount);
    const toAdmit = waitingGuests.slice(0, availableSlots);

    const now = new Date();
    const effective = computeEffectiveGuestPermissions(meeting);

    await Promise.all(
      toAdmit.map(async (g) => {
        g.status = "ADMITTED";
        g.joinedAt = g.joinedAt || now;
        await g.save();
        io.to(getGuestPersonalRoom(g.guestId)).emit("guest:admitted", {
          meetingId: String(meetingId),
          guestId: g.guestId,
          status: "ADMITTED",
          permissions: computeEffectiveGuestPermissions(meeting, g),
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
  if (meeting.activeScreenShare?.identity !== identity) return;

  await Meeting.updateOne(
    { _id: meeting._id, "activeScreenShare.identity": identity },
    { $set: { activeScreenShare: { identity: null, displayName: "", startedAt: null } } },
  );
  await emitToAllMeetingSockets(meeting._id, "meeting:screen-share-stopped", {
    meetingId: String(meeting._id),
    identity,
  });
}

export async function startUserScreenShare(req, res) {
  try {
    const { meetingId } = req.params;
    const user = req.user;
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: user._id, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Not authorized" });

    const perms = computeEffectiveUserPermissions(meeting, participant);
    if (!perms.canShareScreen) {
      return res.status(403).json({ message: "Screen sharing is disabled by the host" });
    }

    const identity = buildUserLiveKitIdentity(user._id);
    const allowSimultaneous = Boolean(meeting.settings?.allowSimultaneousScreenShare);
    const updated = await Meeting.findOneAndUpdate(
      {
        _id: meetingId,
        status: { $in: ["SCHEDULED", "LIVE"] },
        ...(allowSimultaneous
          ? {}
          : {
              $or: [
                { "activeScreenShare.identity": null },
                { "activeScreenShare.identity": identity },
              ],
            }),
      },
      {
        $set: {
          activeScreenShare: {
            identity,
            displayName: user.fullName,
            startedAt: new Date(),
          },
        },
      },
      { returnDocument: "after" },
    );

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
    const user = req.user;
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: user._id, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Not authorized" });

    const identity = buildUserLiveKitIdentity(user._id);
    const isModerator = participant.role === "HOST" || participant.role === "CO_HOST";
    if (
      meeting.activeScreenShare?.identity &&
      meeting.activeScreenShare.identity !== identity &&
      !isModerator
    ) {
      return res.status(403).json({ message: "Cannot stop another participant's screen share" });
    }

    meeting.activeScreenShare = { identity: null, displayName: "", startedAt: null };
    await meeting.save();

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
    const perms = computeEffectiveGuestPermissions(meeting, guest);
    if (!perms.canShareScreen) {
      return res.status(403).json({ message: "Screen sharing is not permitted for guests" });
    }

    const identity = buildGuestLiveKitIdentity(guest.guestId);
    const allowSimultaneous = Boolean(meeting.settings?.allowSimultaneousScreenShare);
    const updated = await Meeting.findOneAndUpdate(
      {
        _id: meeting._id,
        status: { $in: ["SCHEDULED", "LIVE"] },
        ...(allowSimultaneous
          ? {}
          : {
              $or: [
                { "activeScreenShare.identity": null },
                { "activeScreenShare.identity": identity },
              ],
            }),
      },
      {
        $set: {
          activeScreenShare: {
            identity,
            displayName: guest.displayName,
            startedAt: new Date(),
          },
        },
      },
      { returnDocument: "after" },
    );

    if (!updated) {
      return res.status(409).json({
        message: `${meeting.activeScreenShare?.displayName || "Another participant"} is already sharing their screen`,
      });
    }

    await emitToAllMeetingSockets(meeting._id, "meeting:screen-share-started", {
      meetingId: String(meeting._id),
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
    const identity = buildGuestLiveKitIdentity(guest.guestId);
    if (meeting.activeScreenShare?.identity === identity) {
      meeting.activeScreenShare = { identity: null, displayName: "", startedAt: null };
      await meeting.save();
    }

    await emitToAllMeetingSockets(meeting._id, "meeting:screen-share-stopped", {
      meetingId: String(meeting._id),
      identity,
    });

    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Error in stopGuestScreenShare:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
