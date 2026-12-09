import crypto from "node:crypto";
import Meeting, { MEETING_VISIBILITIES } from "../models/meeting.model.js";
import MeetingParticipant from "../models/meetingParticipant.model.js";
import MeetingInvitation from "../models/meetingInvitation.model.js";
import User from "../models/user.model.js";
import { getUserRoom, io } from "../lib/socket.js";
import { revokeMeetingGuestSessions } from "../lib/guestSignaling.js";
import {
  closeLiveKitRoom,
  disconnectLiveKitParticipant,
  ensureMeetingLiveKitRoom,
  hasLiveKitConfig,
  updateLiveKitParticipantPermissions,
} from "../lib/livekit.js";
import { buildUserLiveKitIdentity } from "../lib/livekitToken.js";
import { computeEffectiveUserPermissions } from "./livekit.controller.js";
import { clearActiveScreenShareIfOwned } from "./meetingModeration.controller.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import {
  buildMeetingLink,
  canEditMeeting,
  canInviteToMeeting,
  generateMeetingCode,
  parseMeetingSchedule,
} from "../lib/meetingHelpers.js";
import { isValidObjectId } from "./conversation.controller.js";

const meetingCreateLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const meetingInviteLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });

async function emitToMeetingParticipants(meetingId, event, payload, extraUserIds = []) {
  const participants = await MeetingParticipant.find({
    meetingId,
    status: { $ne: "REMOVED" },
  })
    .select("userId")
    .lean();

  const rooms = Array.from(
    new Set([
      ...participants.map((p) => String(p.userId)),
      ...extraUserIds.map((id) => String(id)),
    ]),
  ).map((id) => getUserRoom(id));

  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

async function formatMeetingDetails(meetingDoc, viewerUserId) {
  const meeting = meetingDoc.toObject ? meetingDoc.toObject() : { ...meetingDoc };
  const [host, participantDocs] = await Promise.all([
    User.findById(meeting.hostId).select("_id fullName profilePic").lean(),
    MeetingParticipant.find({ meetingId: meeting._id })
      .populate("userId", "_id fullName email profilePic")
      .lean(),
  ]);

  const myParticipant = participantDocs.find(
    (p) => String(p.userId?._id || p.userId) === String(viewerUserId),
  );
  const canSeeEmails = myParticipant?.role === "HOST" || myParticipant?.role === "CO_HOST";

  const participants = participantDocs.map((p) => {
    const user = p.userId || {};
    return {
      _id: p._id,
      userId: user._id || p.userId,
      fullName: user.fullName || "User",
      profilePic: user.profilePic || "",
      ...(canSeeEmails ? { email: user.email || "" } : {}),
      role: p.role,
      status: p.status,
      joinedAt: p.joinedAt,
      leftAt: p.leftAt,
      attendanceDurationSeconds: p.attendanceDurationSeconds || 0,
    };
  });

  return {
    ...meeting,
    host,
    participants,
    participantCount: participants.filter((p) => p.status !== "REMOVED").length,
    myRole: myParticipant?.role || null,
    myStatus: myParticipant?.status || null,
  };
}

async function inviteUsersAndEmails({ meeting, actor, userIds = [], emails = [] }) {
  const validUserIds = [...new Set(userIds.map((id) => String(id).trim()).filter(Boolean))].filter(
    (id) => isValidObjectId(id) && id !== String(actor._id),
  );

  const addedParticipants = [];
  if (validUserIds.length > 0) {
    const users = await User.find({ _id: { $in: validUserIds } })
      .select("_id fullName profilePic")
      .lean();

    for (const u of users) {
      const existing = await MeetingParticipant.findOne({
        meetingId: meeting._id,
        userId: u._id,
      }).lean();

      if (!existing || existing.status === "REMOVED") {
        await MeetingParticipant.updateOne(
          { meetingId: meeting._id, userId: u._id },
          {
            $set: {
              role: "PARTICIPANT",
              status: "INVITED",
              invitedBy: actor._id,
            },
          },
          { upsert: true },
        );
        addedParticipants.push(u);
      }
    }
  }

  const emailInvitations = [];
  const normalizedEmails = [
    ...new Set(
      emails
        .map((e) => String(e || "").trim().toLowerCase())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
    ),
  ];

  const expiresAt = meeting.scheduledEndAt
    ? new Date(new Date(meeting.scheduledEndAt).getTime() + 24 * 60 * 60 * 1000)
    : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  for (const email of normalizedEmails) {
    const rawToken = crypto.randomBytes(24).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

    const inv = await MeetingInvitation.create({
      meetingId: meeting._id,
      invitedBy: actor._id,
      email,
      tokenHash,
      expiresAt,
      status: "PENDING",
      emailDeliveryStatus: "NOT_CONFIGURED",
    });

    emailInvitations.push({
      _id: inv._id,
      email: inv.email,
      emailDeliveryStatus: inv.emailDeliveryStatus,
      shareLink: meeting.meetingLink,
    });
  }

  for (const u of addedParticipants) {
    io.to(getUserRoom(u._id)).emit("meeting:invitation-received", {
      meetingId: String(meeting._id),
      title: meeting.title,
      meetingCode: meeting.meetingCode,
      meetingLink: meeting.meetingLink,
      scheduledStartAt: meeting.scheduledStartAt,
      timezone: meeting.timezone,
      hostName: actor.fullName,
    });
  }

  return { addedParticipants, emailInvitations };
}

export async function createInstantMeeting(req, res) {
  try {
    const host = req.user;
    if (!meetingCreateLimiter.isAllowed(String(host._id))) {
      return res.status(429).json({ message: "Too many meeting requests; please wait" });
    }

    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140)
        : `${host.fullName}'s Instant Meeting`;
    const description =
      typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 1000) : "";

    // Guard against accidental double-click duplicate creation within 5 seconds
    const recentDuplicate = await Meeting.findOne({
      hostId: host._id,
      status: "LIVE",
      title,
      createdAt: { $gte: new Date(Date.now() - 5000) },
    });
    if (recentDuplicate) {
      const formatted = await formatMeetingDetails(recentDuplicate, host._id);
      return res.status(200).json(formatted);
    }

    const now = new Date();
    const meetingCode = generateMeetingCode();
    const meetingLink = buildMeetingLink(meetingCode);

    const meeting = await Meeting.create({
      title,
      description,
      hostId: host._id,
      meetingCode,
      meetingLink,
      scheduledStartAt: now,
      actualStartedAt: now,
      timezone: typeof req.body?.timezone === "string" ? req.body.timezone : "UTC",
      status: "LIVE",
      visibility: "INVITE_ONLY",
      auditLog: [{ action: "CREATED", actorId: host._id, at: now, details: "Instant meeting started" }],
    });

    await MeetingParticipant.create({
      meetingId: meeting._id,
      userId: host._id,
      role: "HOST",
      status: "JOINED",
      joinedAt: now,
    });

    if (Array.isArray(req.body?.inviteeIds) || Array.isArray(req.body?.inviteeEmails)) {
      await inviteUsersAndEmails({
        meeting,
        actor: host,
        userIds: req.body.inviteeIds || [],
        emails: req.body.inviteeEmails || [],
      });
    }

    const formatted = await formatMeetingDetails(meeting, host._id);
    if (meeting.livekitRoomName === undefined) {
      await ensureMeetingLiveKitRoom(meeting).catch(() => {});
    }
    await emitToMeetingParticipants(meeting._id, "meeting:created", formatted);

    return res.status(201).json(formatted);
  } catch (error) {
    console.error("Error in createInstantMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function createScheduledMeeting(req, res) {
  try {
    const host = req.user;
    if (!meetingCreateLimiter.isAllowed(String(host._id))) {
      return res.status(429).json({ message: "Too many meeting requests; please wait" });
    }

    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    const description =
      typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 1000) : "";

    if (!title || title.length > 140) {
      return res.status(400).json({ message: "Title must be between 1 and 140 characters" });
    }

    const parsedSchedule = parseMeetingSchedule({
      scheduledStartAt: req.body?.scheduledStartAt,
      scheduledEndAt: req.body?.scheduledEndAt,
      date: req.body?.date,
      startTime: req.body?.startTime,
      endTime: req.body?.endTime,
      timezone: req.body?.timezone || "UTC",
    });

    if (parsedSchedule.error) {
      return res.status(400).json({ message: parsedSchedule.error });
    }

    const visibility = MEETING_VISIBILITIES.includes(req.body?.visibility)
      ? req.body.visibility
      : "INVITE_ONLY";

    const meetingCode = generateMeetingCode();
    const meetingLink = buildMeetingLink(meetingCode);
    const now = new Date();

    const meeting = await Meeting.create({
      title,
      description,
      hostId: host._id,
      meetingCode,
      meetingLink,
      scheduledStartAt: parsedSchedule.startUtc,
      scheduledEndAt: parsedSchedule.endUtc,
      timezone: parsedSchedule.timezone,
      status: "SCHEDULED",
      visibility,
      settings: {
        allowEarlyJoinMinutes: req.body?.settings?.allowEarlyJoinMinutes ?? 15,
        allowCoHostsToInvite: req.body?.settings?.allowCoHostsToInvite ?? true,
        allowCoHostsToEdit: req.body?.settings?.allowCoHostsToEdit ?? true,
        reminderMinutesBefore: req.body?.settings?.reminderMinutesBefore ?? 10,
      },
      auditLog: [{ action: "CREATED", actorId: host._id, at: now, details: "Scheduled meeting" }],
    });

    await MeetingParticipant.create({
      meetingId: meeting._id,
      userId: host._id,
      role: "HOST",
      status: "ACCEPTED",
    });

    const inviteResult = await inviteUsersAndEmails({
      meeting,
      actor: host,
      userIds: req.body?.inviteeIds || [],
      emails: req.body?.inviteeEmails || [],
    });

    const formatted = await formatMeetingDetails(meeting, host._id);
    if (meeting.livekitRoomName === undefined) {
      await ensureMeetingLiveKitRoom(meeting).catch(() => {});
    }
    await emitToMeetingParticipants(meeting._id, "meeting:created", formatted);

    return res.status(201).json({
      ...formatted,
      emailInvitations: inviteResult.emailInvitations,
    });
  } catch (error) {
    console.error("Error in createScheduledMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMeetings(req, res) {
  try {
    const userId = req.user._id;
    const filterType = typeof req.query.filter === "string" ? req.query.filter : "upcoming";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const myParticipations = await MeetingParticipant.find({
      userId,
      status: { $ne: "REMOVED" },
    }).lean();

    if (myParticipations.length === 0) {
      return res.status(200).json({
        meetings: [],
        pagination: { page, limit, total: 0, hasMore: false },
      });
    }

    const meetingIds = myParticipations.map((p) => p.meetingId);
    const query = { _id: { $in: meetingIds } };

    if (filterType === "upcoming") {
      query.status = { $in: ["SCHEDULED", "LIVE"] };
    } else if (filterType === "past") {
      query.status = { $in: ["ENDED", "EXPIRED"] };
    } else if (filterType === "cancelled") {
      query.status = "CANCELLED";
    } else if (filterType === "hosted") {
      query.hostId = userId;
    } else if (filterType === "invited") {
      query.hostId = { $ne: userId };
    }

    const [total, meetings] = await Promise.all([
      Meeting.countDocuments(query),
      Meeting.find(query)
        .sort({ scheduledStartAt: filterType === "upcoming" ? 1 : -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const formatted = await Promise.all(meetings.map((m) => formatMeetingDetails(m, userId)));

    return res.status(200).json({
      meetings: formatted,
      pagination: { page, limit, total, hasMore: skip + formatted.length < total },
    });
  } catch (error) {
    console.error("Error in getMeetings:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMeetingHistory(req, res) {
  req.query = { ...req.query, filter: "past" };
  return getMeetings(req, res);
}

export async function getMeetingById(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Access denied" });

    const formatted = await formatMeetingDetails(meeting, userId);
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getMeetingById:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function validateJoinByCode(req, res) {
  try {
    const code = typeof req.params.meetingCode === "string" ? req.params.meetingCode.trim() : "";
    const userId = req.user._id;

    const meeting = await Meeting.findOne({ meetingCode: code });
    if (!meeting) {
      return res.status(404).json({ message: "Invalid meeting link or code" });
    }

    if (meeting.status === "CANCELLED") {
      return res.status(410).json({ message: "This meeting has been cancelled", status: "CANCELLED" });
    }
    if (meeting.status === "ENDED") {
      return res.status(410).json({ message: "This meeting has ended", status: "ENDED" });
    }
    if (meeting.status === "EXPIRED") {
      return res.status(410).json({ message: "This meeting has expired", status: "EXPIRED" });
    }

    const participant = await MeetingParticipant.findOne({ meetingId: meeting._id, userId }).lean();
    if (participant?.status === "REMOVED") {
      return res.status(403).json({ message: "You were removed from this meeting" });
    }
    if (meeting.isLocked && participant?.status !== "JOINED" && participant?.role !== "HOST" && participant?.role !== "CO_HOST") {
      return res.status(403).json({ message: "Meeting is locked by the host", status: "LOCKED" });
    }

    if (meeting.visibility === "PRIVATE" && !participant) {
      return res.status(403).json({ message: "This is a private meeting; invitation required" });
    }

    if (meeting.status === "SCHEDULED" && meeting.scheduledStartAt) {
      const earlyWindowMs = (meeting.settings?.allowEarlyJoinMinutes ?? 15) * 60_000;
      const earliestJoin = new Date(meeting.scheduledStartAt).getTime() - earlyWindowMs;
      if (Date.now() < earliestJoin) {
        return res.status(403).json({
          message: "Meeting is not open for joining yet",
          status: "TOO_EARLY",
          scheduledStartAt: meeting.scheduledStartAt,
          timezone: meeting.timezone,
        });
      }
    }

    const formatted = await formatMeetingDetails(meeting, userId);
    return res.status(200).json({ canJoin: true, meeting: formatted });
  } catch (error) {
    console.error("Error in validateJoinByCode:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateMeeting(req, res) {
  try {
    const { meetingId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: actor._id, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!canEditMeeting(meeting, participant)) {
      return res.status(403).json({ message: "Not authorized to edit this meeting" });
    }
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: `Cannot edit a ${meeting.status.toLowerCase()} meeting` });
    }

    if (req.body?.title !== undefined) {
      const nextTitle = String(req.body.title || "").trim();
      if (!nextTitle || nextTitle.length > 140) {
        return res.status(400).json({ message: "Title must be between 1 and 140 characters" });
      }
      meeting.title = nextTitle;
    }

    if (req.body?.description !== undefined) {
      meeting.description = String(req.body.description || "").trim().slice(0, 1000);
    }

    if (
      req.body?.date ||
      req.body?.startTime ||
      req.body?.endTime ||
      req.body?.scheduledStartAt ||
      req.body?.scheduledEndAt
    ) {
      const parsed = parseMeetingSchedule({
        scheduledStartAt: req.body.scheduledStartAt || meeting.scheduledStartAt,
        scheduledEndAt: req.body.scheduledEndAt || meeting.scheduledEndAt,
        date: req.body.date,
        startTime: req.body.startTime,
        endTime: req.body.endTime,
        timezone: req.body.timezone || meeting.timezone,
      });
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      meeting.scheduledStartAt = parsed.startUtc;
      meeting.scheduledEndAt = parsed.endUtc;
      meeting.timezone = parsed.timezone;
      meeting.reminderSentAt = null;
    }

    meeting.auditLog.push({
      action: "UPDATED",
      actorId: actor._id,
      at: new Date(),
      details: "Meeting details updated",
    });
    await meeting.save();

    const formatted = await formatMeetingDetails(meeting, actor._id);
    const targetIdentity = buildUserLiveKitIdentity(targetUserId);
    if (meeting.livekitRoomName) {
      await disconnectLiveKitParticipant(meeting.livekitRoomName, targetIdentity);
    }
    await clearActiveScreenShareIfOwned(meeting, targetIdentity);
    await emitToMeetingParticipants(meeting._id, "meeting:updated", formatted);
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in updateMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function inviteParticipants(req, res) {
  try {
    const { meetingId } = req.params;
    const actor = req.user;

    if (!meetingInviteLimiter.isAllowed(String(actor._id))) {
      return res.status(429).json({ message: "Too many invitation requests" });
    }
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: actor._id, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!canInviteToMeeting(meeting, participant)) {
      return res.status(403).json({ message: "Not authorized to invite participants" });
    }
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: "Cannot invite to an inactive meeting" });
    }

    const result = await inviteUsersAndEmails({
      meeting,
      actor,
      userIds: req.body?.userIds || [],
      emails: req.body?.emails || [],
    });

    const formatted = await formatMeetingDetails(meeting, actor._id);
    const targetIdentity = buildUserLiveKitIdentity(targetUserId);
    if (meeting.livekitRoomName) {
      await disconnectLiveKitParticipant(meeting.livekitRoomName, targetIdentity);
    }
    await clearActiveScreenShareIfOwned(meeting, targetIdentity);
    await emitToMeetingParticipants(meeting._id, "meeting:updated", formatted);

    return res.status(200).json({
      meeting: formatted,
      ...result,
    });
  } catch (error) {
    console.error("Error in inviteParticipants:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function acceptMeetingInvitation(req, res) {
  return respondToInvitation(req, res, "ACCEPTED");
}

export async function declineMeetingInvitation(req, res) {
  return respondToInvitation(req, res, "DECLINED");
}

async function respondToInvitation(req, res, nextStatus) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await MeetingParticipant.findOne({ meetingId, userId });
    if (!participant || participant.status === "REMOVED") {
      return res.status(404).json({ message: "Meeting invitation not found" });
    }

    participant.status = nextStatus;
    await participant.save();

    await emitToMeetingParticipants(meetingId, "meeting:invitation-updated", {
      meetingId: String(meetingId),
      userId: String(userId),
      status: nextStatus,
    });

    return res.status(200).json({ meetingId: String(meetingId), status: nextStatus });
  } catch (error) {
    console.error("Error in respondToInvitation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function joinMeeting(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const meeting = await Meeting.findById(meetingId);
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(410).json({ message: `Meeting is ${meeting.status.toLowerCase()}` });
    }

    let participant = await MeetingParticipant.findOne({ meetingId, userId });
    if (participant?.status === "REMOVED") {
      return res.status(403).json({ message: "You were removed from this meeting" });
    }
    if (meeting.isLocked && participant?.status !== "JOINED" && participant?.role !== "HOST" && participant?.role !== "CO_HOST") {
      return res.status(403).json({ message: "Meeting is locked by the host" });
    }

    if (!participant && meeting.visibility === "PRIVATE") {
      return res.status(403).json({ message: "Private meeting: invitation required" });
    }

    const now = new Date();
    if (!participant) {
      participant = await MeetingParticipant.create({
        meetingId,
        userId,
        role: "PARTICIPANT",
        status: "JOINED",
        joinedAt: now,
      });
    } else {
      participant.status = "JOINED";
      participant.joinedAt = now;
      participant.leftAt = null;
      await participant.save();
    }

    let becameLive = false;
    if (meeting.status === "SCHEDULED" && (participant.role === "HOST" || participant.role === "CO_HOST")) {
      meeting.status = "LIVE";
      meeting.actualStartedAt = meeting.actualStartedAt || now;
      meeting.auditLog.push({ action: "STARTED", actorId: userId, at: now });
      await meeting.save();
      becameLive = true;
    }

    const formatted = await formatMeetingDetails(meeting, userId);
    if (becameLive) {
      await emitToMeetingParticipants(meetingId, "meeting:started", formatted);
    }
    await emitToMeetingParticipants(meetingId, "meeting:participant-joined", {
      meetingId: String(meetingId),
      userId: String(userId),
      meeting: formatted,
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in joinMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function leaveMeeting(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await MeetingParticipant.findOne({ meetingId, userId });
    if (!participant || participant.status === "REMOVED") {
      return res.status(404).json({ message: "Participant record not found" });
    }

    const now = new Date();
    const sessionSeconds = participant.joinedAt
      ? Math.max(0, Math.round((now.getTime() - new Date(participant.joinedAt).getTime()) / 1000))
      : 0;

    participant.status = "LEFT";
    participant.leftAt = now;
    participant.attendanceDurationSeconds =
      (participant.attendanceDurationSeconds || 0) + sessionSeconds;
    await participant.save();

    await emitToMeetingParticipants(meetingId, "meeting:participant-left", {
      meetingId: String(meetingId),
      userId: String(userId),
      leftAt: now,
    });

    return res.status(200).json({ meetingId: String(meetingId), status: "LEFT" });
  } catch (error) {
    console.error("Error in leaveMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateParticipantRole(req, res) {
  try {
    const { meetingId, userId: targetUserId } = req.params;
    const actor = req.user;
    const nextRole = req.body?.role;

    if (!["CO_HOST", "PARTICIPANT"].includes(nextRole)) {
      return res.status(400).json({ message: "Role must be CO_HOST or PARTICIPANT" });
    }
    if (!isValidObjectId(meetingId) || !isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [meeting, actorParticipant, targetParticipant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: actor._id }),
      MeetingParticipant.findOne({ meetingId, userId: targetUserId }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (actorParticipant?.role !== "HOST") {
      return res.status(403).json({ message: "Only the meeting host can change roles" });
    }
    if (!targetParticipant || targetParticipant.status === "REMOVED") {
      return res.status(404).json({ message: "Participant not found" });
    }
    if (targetParticipant.role === "HOST") {
      return res.status(400).json({ message: "Cannot change host role" });
    }

    targetParticipant.role = nextRole;
    await targetParticipant.save();

    if (meeting.livekitRoomName && hasLiveKitConfig()) {
      await updateLiveKitParticipantPermissions(
        meeting.livekitRoomName,
        buildUserLiveKitIdentity(targetUserId),
        computeEffectiveUserPermissions(meeting, targetParticipant),
      ).catch(() => {});
    }

    meeting.auditLog.push({
      action: "ROLE_CHANGED",
      actorId: actor._id,
      at: new Date(),
      details: `${targetUserId} -> ${nextRole}`,
    });
    await meeting.save();

    const formatted = await formatMeetingDetails(meeting, actor._id);
    const targetIdentity = buildUserLiveKitIdentity(targetUserId);
    if (meeting.livekitRoomName) {
      await disconnectLiveKitParticipant(meeting.livekitRoomName, targetIdentity);
    }
    await clearActiveScreenShareIfOwned(meeting, targetIdentity);
    await emitToMeetingParticipants(meetingId, "meeting:participant-role-updated", {
      meetingId: String(meetingId),
      userId: String(targetUserId),
      role: nextRole,
      meeting: formatted,
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in updateParticipantRole:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function removeParticipant(req, res) {
  try {
    const { meetingId, userId: targetUserId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(meetingId) || !isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [meeting, actorParticipant, targetParticipant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: actor._id }),
      MeetingParticipant.findOne({ meetingId, userId: targetUserId }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!actorParticipant || (actorParticipant.role !== "HOST" && actorParticipant.role !== "CO_HOST")) {
      return res.status(403).json({ message: "Not authorized to remove participants" });
    }
    if (!targetParticipant || targetParticipant.status === "REMOVED") {
      return res.status(404).json({ message: "Participant not found" });
    }
    if (targetParticipant.role === "HOST") {
      return res.status(403).json({ message: "Cannot remove the meeting host" });
    }
    if (actorParticipant.role === "CO_HOST" && targetParticipant.role === "CO_HOST") {
      return res.status(403).json({ message: "Co-hosts cannot remove other co-hosts" });
    }

    targetParticipant.status = "REMOVED";
    targetParticipant.leftAt = new Date();
    await targetParticipant.save();

    meeting.auditLog.push({
      action: "PARTICIPANT_REMOVED",
      actorId: actor._id,
      at: new Date(),
      details: String(targetUserId),
    });
    await meeting.save();

    const formatted = await formatMeetingDetails(meeting, actor._id);
    const targetIdentity = buildUserLiveKitIdentity(targetUserId);
    if (meeting.livekitRoomName) {
      await disconnectLiveKitParticipant(meeting.livekitRoomName, targetIdentity);
    }
    await clearActiveScreenShareIfOwned(meeting, targetIdentity);
    await emitToMeetingParticipants(
      meetingId,
      "meeting:participant-removed",
      { meetingId: String(meetingId), removedUserId: String(targetUserId), meeting: formatted },
      [targetUserId],
    );

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in removeParticipant:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function endMeeting(req, res) {
  return finishMeeting(req, res, "ENDED");
}

export async function cancelMeeting(req, res) {
  return finishMeeting(req, res, "CANCELLED");
}

async function finishMeeting(req, res, targetStatus) {
  try {
    const { meetingId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const meeting = await Meeting.findById(meetingId);
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    if (String(meeting.hostId) !== String(actor._id)) {
      return res.status(403).json({ message: "Only the meeting host can end or cancel a meeting" });
    }

    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: `Meeting is already ${meeting.status.toLowerCase()}` });
    }

    const now = new Date();
    meeting.status = targetStatus;
    meeting.actualEndedAt = now;
    meeting.auditLog.push({
      action: targetStatus,
      actorId: actor._id,
      at: now,
    });
    await meeting.save();

    const joinedParticipants = await MeetingParticipant.find({
      meetingId,
      status: "JOINED",
    });

    await Promise.all(
      joinedParticipants.map((p) => {
        const extra = p.joinedAt
          ? Math.max(0, Math.round((now.getTime() - new Date(p.joinedAt).getTime()) / 1000))
          : 0;
        p.status = "LEFT";
        p.leftAt = now;
        p.attendanceDurationSeconds = (p.attendanceDurationSeconds || 0) + extra;
        return p.save();
      }),
    );

    const formatted = await formatMeetingDetails(meeting, actor._id);
    const eventName = targetStatus === "CANCELLED" ? "meeting:cancelled" : "meeting:ended";
    await emitToMeetingParticipants(meetingId, eventName, formatted);
    await revokeMeetingGuestSessions(io, meetingId);
    if (meeting.livekitRoomName) {
      await closeLiveKitRoom(meeting.livekitRoomName);
    }

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in finishMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMeetingParticipants(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant) return res.status(403).json({ message: "Access denied" });

    const formatted = await formatMeetingDetails(meeting, userId);
    return res.status(200).json({ participants: formatted.participants });
  } catch (error) {
    console.error("Error in getMeetingParticipants:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMeetingAttendance(req, res) {
  try {
    const { meetingId } = req.params;
    const userId = req.user._id;
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId, status: { $ne: "REMOVED" } }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!participant || (participant.role !== "HOST" && participant.role !== "CO_HOST")) {
      return res.status(403).json({ message: "Only host and co-hosts can view attendance" });
    }

    const formatted = await formatMeetingDetails(meeting, userId);
    return res.status(200).json({
      meetingId: String(meeting._id),
      status: meeting.status,
      actualStartedAt: meeting.actualStartedAt,
      actualEndedAt: meeting.actualEndedAt,
      attendance: formatted.participants.map((p) => ({
        userId: p.userId,
        fullName: p.fullName,
        role: p.role,
        status: p.status,
        joinedAt: p.joinedAt,
        leftAt: p.leftAt,
        attendanceDurationSeconds: p.attendanceDurationSeconds,
      })),
    });
  } catch (error) {
    console.error("Error in getMeetingAttendance:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
