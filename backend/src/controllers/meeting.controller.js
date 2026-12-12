import crypto from "node:crypto";
import prisma from "../lib/prisma.js";
import { MEETING_VISIBILITIES } from "../lib/constants.js";
import { isValidId } from "../lib/id.js";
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

const meetingCreateLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const meetingInviteLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });

async function emitToMeetingParticipants(meetingId, event, payload, extraUserIds = []) {
  const participants = await prisma.meetingParticipant.findMany({
    where: { meetingId, status: { not: "REMOVED" } },
    select: { userId: true },
  });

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

async function formatMeetingDetails(meeting, viewerUserId) {
  const meetingId = meeting.id || meeting._id;
  const [host, participantRows] = await Promise.all([
    prisma.user.findUnique({
      where: { id: meeting.hostId },
      select: { id: true, fullName: true, profilePic: true },
    }),
    prisma.meetingParticipant.findMany({
      where: { meetingId },
      include: {
        user: { select: { id: true, fullName: true, email: true, profilePic: true } },
      },
    }),
  ]);

  const myParticipant = participantRows.find((p) => String(p.userId) === String(viewerUserId));
  const canSeeEmails = myParticipant?.role === "HOST" || myParticipant?.role === "CO_HOST";

  const participants = participantRows.map((p) => {
    const user = p.user || {};
    return {
      _id: p.id,
      userId: user.id || p.userId,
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
    _id: meetingId,
    host: host ? { _id: host.id, fullName: host.fullName, profilePic: host.profilePic || "" } : null,
    participants,
    participantCount: participants.filter((p) => p.status !== "REMOVED").length,
    myRole: myParticipant?.role || null,
    myStatus: myParticipant?.status || null,
  };
}

async function inviteUsersAndEmails({ meeting, actor, userIds = [], emails = [] }) {
  const meetingId = meeting.id || meeting._id;
  const actorId = String(actor._id);
  const validUserIds = [...new Set(userIds.map((id) => String(id).trim()).filter(Boolean))].filter(
    (id) => isValidId(id) && id !== actorId,
  );

  const addedParticipants = [];
  if (validUserIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { id: { in: validUserIds } },
      select: { id: true, fullName: true, profilePic: true },
    });

    for (const u of users) {
      const existing = await prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId: u.id } },
      });

      if (!existing || existing.status === "REMOVED") {
        await prisma.meetingParticipant.upsert({
          where: { meetingId_userId: { meetingId, userId: u.id } },
          update: { role: "PARTICIPANT", status: "INVITED", invitedById: actorId },
          create: {
            meetingId,
            userId: u.id,
            role: "PARTICIPANT",
            status: "INVITED",
            invitedById: actorId,
          },
        });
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

    const inv = await prisma.meetingInvitation.create({
      data: {
        meetingId,
        invitedById: actorId,
        email,
        tokenHash,
        expiresAt,
        status: "PENDING",
        emailDeliveryStatus: "NOT_CONFIGURED",
      },
    });

    emailInvitations.push({
      _id: inv.id,
      email: inv.email,
      emailDeliveryStatus: inv.emailDeliveryStatus,
      shareLink: meeting.meetingLink,
    });
  }

  for (const u of addedParticipants) {
    io.to(getUserRoom(u.id)).emit("meeting:invitation-received", {
      meetingId: String(meetingId),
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
    const hostId = String(host._id);
    if (!meetingCreateLimiter.isAllowed(hostId)) {
      return res.status(429).json({ message: "Too many meeting requests; please wait" });
    }

    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140)
        : `${host.fullName}'s Instant Meeting`;
    const description =
      typeof req.body?.description === "string" ? req.body.description.trim().slice(0, 1000) : "";

    const recentDuplicate = await prisma.meeting.findFirst({
      where: {
        hostId,
        status: "LIVE",
        title,
        createdAt: { gte: new Date(Date.now() - 5000) },
      },
    });
    if (recentDuplicate) {
      const formatted = await formatMeetingDetails(recentDuplicate, hostId);
      return res.status(200).json(formatted);
    }

    const now = new Date();
    const meetingCode = generateMeetingCode();
    const meetingLink = buildMeetingLink(meetingCode);

    const meeting = await prisma.$transaction(async (tx) => {
      const created = await tx.meeting.create({
        data: {
          title,
          description,
          hostId,
          meetingCode,
          meetingLink,
          scheduledStartAt: now,
          actualStartedAt: now,
          timezone: typeof req.body?.timezone === "string" ? req.body.timezone : "UTC",
          status: "LIVE",
          visibility: "INVITE_ONLY",
        },
      });

      await tx.meetingParticipant.create({
        data: {
          meetingId: created.id,
          userId: hostId,
          role: "HOST",
          status: "JOINED",
          joinedAt: now,
        },
      });

      await tx.meetingAuditLog.create({
        data: {
          meetingId: created.id,
          action: "CREATED",
          actorId: hostId,
          details: "Instant meeting started",
          at: now,
        },
      });

      return created;
    });

    if (Array.isArray(req.body?.inviteeIds) || Array.isArray(req.body?.inviteeEmails)) {
      await inviteUsersAndEmails({
        meeting,
        actor: host,
        userIds: req.body.inviteeIds || [],
        emails: req.body.inviteeEmails || [],
      });
    }

    const formatted = await formatMeetingDetails(meeting, hostId);
    if (!meeting.livekitRoomName) {
      await ensureMeetingLiveKitRoom(meeting).catch(() => {});
    }
    await emitToMeetingParticipants(meeting.id, "meeting:created", formatted);

    return res.status(201).json(formatted);
  } catch (error) {
    console.error("Error in createInstantMeeting:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function createScheduledMeeting(req, res) {
  try {
    const host = req.user;
    const hostId = String(host._id);
    if (!meetingCreateLimiter.isAllowed(hostId)) {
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

    const meeting = await prisma.$transaction(async (tx) => {
      const created = await tx.meeting.create({
        data: {
          title,
          description,
          hostId,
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
        },
      });

      await tx.meetingParticipant.create({
        data: {
          meetingId: created.id,
          userId: hostId,
          role: "HOST",
          status: "ACCEPTED",
        },
      });

      await tx.meetingAuditLog.create({
        data: {
          meetingId: created.id,
          action: "CREATED",
          actorId: hostId,
          details: "Scheduled meeting",
          at: now,
        },
      });

      return created;
    });

    const inviteResult = await inviteUsersAndEmails({
      meeting,
      actor: host,
      userIds: req.body?.inviteeIds || [],
      emails: req.body?.inviteeEmails || [],
    });

    const formatted = await formatMeetingDetails(meeting, hostId);
    if (!meeting.livekitRoomName) {
      await ensureMeetingLiveKitRoom(meeting).catch(() => {});
    }
    await emitToMeetingParticipants(meeting.id, "meeting:created", formatted);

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
    const userId = String(req.user._id);
    const filterType = typeof req.query.filter === "string" ? req.query.filter : "upcoming";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

    const myParticipations = await prisma.meetingParticipant.findMany({
      where: { userId, status: { not: "REMOVED" } },
      select: { meetingId: true },
    });

    if (myParticipations.length === 0) {
      return res.status(200).json({
        meetings: [],
        pagination: { page, limit, total: 0, hasMore: false },
      });
    }

    const meetingIds = Array.from(new Set(myParticipations.map((p) => p.meetingId)));
    const where = { id: { in: meetingIds } };

    if (filterType === "upcoming") {
      where.status = { in: ["SCHEDULED", "LIVE"] };
    } else if (filterType === "past") {
      where.status = { in: ["ENDED", "EXPIRED"] };
    } else if (filterType === "cancelled") {
      where.status = "CANCELLED";
    } else if (filterType === "hosted") {
      where.hostId = userId;
    } else if (filterType === "invited") {
      where.hostId = { not: userId };
    }

    const [total, meetings] = await Promise.all([
      prisma.meeting.count({ where }),
      prisma.meeting.findMany({
        where,
        orderBy: [
          { scheduledStartAt: filterType === "upcoming" ? "asc" : "desc" },
          { createdAt: "desc" },
        ],
        skip,
        take: limit,
      }),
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
    const userId = String(req.user._id);

    const meeting = await prisma.meeting.findUnique({ where: { meetingCode: code } });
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

    const participant = await prisma.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId: meeting.id, userId } },
    });
    if (participant?.status === "REMOVED") {
      return res.status(403).json({ message: "You were removed from this meeting" });
    }
    if (
      meeting.isLocked &&
      participant?.status !== "JOINED" &&
      participant?.role !== "HOST" &&
      participant?.role !== "CO_HOST"
    ) {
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
    const actorId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: actorId, status: { not: "REMOVED" } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (!canEditMeeting(meeting, participant)) {
      return res.status(403).json({ message: "Not authorized to edit this meeting" });
    }
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: `Cannot edit a ${meeting.status.toLowerCase()} meeting` });
    }

    const data = {};
    if (req.body?.title !== undefined) {
      const nextTitle = String(req.body.title || "").trim();
      if (!nextTitle || nextTitle.length > 140) {
        return res.status(400).json({ message: "Title must be between 1 and 140 characters" });
      }
      data.title = nextTitle;
    }

    if (req.body?.description !== undefined) {
      data.description = String(req.body.description || "").trim().slice(0, 1000);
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
      data.scheduledStartAt = parsed.startUtc;
      data.scheduledEndAt = parsed.endUtc;
      data.timezone = parsed.timezone;
      data.reminderSentAt = null;
    }

    const [updated] = await prisma.$transaction([
      prisma.meeting.update({ where: { id: meetingId }, data }),
      prisma.meetingAuditLog.create({
        data: {
          meetingId,
          action: "UPDATED",
          actorId,
          details: "Meeting details updated",
        },
      }),
    ]);

    const formatted = await formatMeetingDetails(updated, actorId);
    await emitToMeetingParticipants(updated.id, "meeting:updated", formatted);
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
    const actorId = String(actor._id);

    if (!meetingInviteLimiter.isAllowed(actorId)) {
      return res.status(429).json({ message: "Too many invitation requests" });
    }
    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId: actorId, status: { not: "REMOVED" } },
      }),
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

    const formatted = await formatMeetingDetails(meeting, actorId);
    await emitToMeetingParticipants(meeting.id, "meeting:updated", formatted);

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
    const userId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await prisma.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
    if (!participant || participant.status === "REMOVED") {
      return res.status(404).json({ message: "Meeting invitation not found" });
    }

    await prisma.meetingParticipant.update({
      where: { id: participant.id },
      data: { status: nextStatus },
    });

    await emitToMeetingParticipants(meetingId, "meeting:invitation-updated", {
      meetingId: String(meetingId),
      userId,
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
    const userId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    let meeting = await prisma.meeting.findUnique({ where: { id: meetingId } });
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(410).json({ message: `Meeting is ${meeting.status.toLowerCase()}` });
    }

    let participant = await prisma.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
    if (participant?.status === "REMOVED") {
      return res.status(403).json({ message: "You were removed from this meeting" });
    }
    if (
      meeting.isLocked &&
      participant?.status !== "JOINED" &&
      participant?.role !== "HOST" &&
      participant?.role !== "CO_HOST"
    ) {
      return res.status(403).json({ message: "Meeting is locked by the host" });
    }

    if (!participant && meeting.visibility === "PRIVATE") {
      return res.status(403).json({ message: "Private meeting: invitation required" });
    }

    const now = new Date();
    participant = await prisma.meetingParticipant.upsert({
      where: { meetingId_userId: { meetingId, userId } },
      update: { status: "JOINED", joinedAt: now, leftAt: null },
      create: {
        meetingId,
        userId,
        role: "PARTICIPANT",
        status: "JOINED",
        joinedAt: now,
      },
    });

    let becameLive = false;
    if (
      meeting.status === "SCHEDULED" &&
      (participant.role === "HOST" || participant.role === "CO_HOST")
    ) {
      [meeting] = await prisma.$transaction([
        prisma.meeting.update({
          where: { id: meetingId },
          data: { status: "LIVE", actualStartedAt: meeting.actualStartedAt || now },
        }),
        prisma.meetingAuditLog.create({
          data: { meetingId, action: "STARTED", actorId: userId, at: now },
        }),
      ]);
      becameLive = true;
    }

    const formatted = await formatMeetingDetails(meeting, userId);
    if (becameLive) {
      await emitToMeetingParticipants(meetingId, "meeting:started", formatted);
    }
    await emitToMeetingParticipants(meetingId, "meeting:participant-joined", {
      meetingId: String(meetingId),
      userId,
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
    const userId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await prisma.meetingParticipant.findUnique({
      where: { meetingId_userId: { meetingId, userId } },
    });
    if (!participant || participant.status === "REMOVED") {
      return res.status(404).json({ message: "Participant record not found" });
    }

    const now = new Date();
    const sessionSeconds = participant.joinedAt
      ? Math.max(0, Math.round((now.getTime() - new Date(participant.joinedAt).getTime()) / 1000))
      : 0;

    await prisma.meetingParticipant.update({
      where: { id: participant.id },
      data: {
        status: "LEFT",
        leftAt: now,
        attendanceDurationSeconds: (participant.attendanceDurationSeconds || 0) + sessionSeconds,
      },
    });

    await emitToMeetingParticipants(meetingId, "meeting:participant-left", {
      meetingId: String(meetingId),
      userId,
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
    const actorId = String(req.user._id);
    const nextRole = req.body?.role;

    if (!["CO_HOST", "PARTICIPANT"].includes(nextRole)) {
      return res.status(400).json({ message: "Role must be CO_HOST or PARTICIPANT" });
    }
    if (!isValidId(meetingId) || !isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [meeting, actorParticipant, targetParticipant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId: actorId } },
      }),
      prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId: targetUserId } },
      }),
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

    const [updatedTarget] = await prisma.$transaction([
      prisma.meetingParticipant.update({
        where: { id: targetParticipant.id },
        data: { role: nextRole },
      }),
      prisma.meetingAuditLog.create({
        data: {
          meetingId,
          action: "ROLE_CHANGED",
          actorId,
          details: `${targetUserId} -> ${nextRole}`,
        },
      }),
    ]);

    if (meeting.livekitRoomName && hasLiveKitConfig()) {
      await updateLiveKitParticipantPermissions(
        meeting.livekitRoomName,
        buildUserLiveKitIdentity(targetUserId),
        computeEffectiveUserPermissions(meeting, updatedTarget),
      ).catch(() => {});
    }

    const formatted = await formatMeetingDetails(meeting, actorId);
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
    const actorId = String(req.user._id);

    if (!isValidId(meetingId) || !isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [meeting, actorParticipant, targetParticipant] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId } }),
      prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId: actorId } },
      }),
      prisma.meetingParticipant.findUnique({
        where: { meetingId_userId: { meetingId, userId: targetUserId } },
      }),
    ]);

    if (!meeting) return res.status(404).json({ message: "Meeting not found" });
    if (
      !actorParticipant ||
      (actorParticipant.role !== "HOST" && actorParticipant.role !== "CO_HOST")
    ) {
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

    await prisma.$transaction([
      prisma.meetingParticipant.update({
        where: { id: targetParticipant.id },
        data: { status: "REMOVED", leftAt: new Date() },
      }),
      prisma.meetingAuditLog.create({
        data: {
          meetingId,
          action: "PARTICIPANT_REMOVED",
          actorId,
          details: String(targetUserId),
        },
      }),
    ]);

    const formatted = await formatMeetingDetails(meeting, actorId);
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
    const actorId = String(req.user._id);

    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const meeting = await prisma.meeting.findUnique({ where: { id: meetingId } });
    if (!meeting) return res.status(404).json({ message: "Meeting not found" });

    if (String(meeting.hostId) !== actorId) {
      return res.status(403).json({ message: "Only the meeting host can end or cancel a meeting" });
    }

    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: `Meeting is already ${meeting.status.toLowerCase()}` });
    }

    const now = new Date();
    const joinedParticipants = await prisma.meetingParticipant.findMany({
      where: { meetingId, status: "JOINED" },
    });

    const [updatedMeeting] = await prisma.$transaction([
      prisma.meeting.update({
        where: { id: meetingId },
        data: { status: targetStatus, actualEndedAt: now },
      }),
      prisma.meetingAuditLog.create({
        data: { meetingId, action: targetStatus, actorId, at: now },
      }),
      ...joinedParticipants.map((p) => {
        const extra = p.joinedAt
          ? Math.max(0, Math.round((now.getTime() - new Date(p.joinedAt).getTime()) / 1000))
          : 0;
        return prisma.meetingParticipant.update({
          where: { id: p.id },
          data: {
            status: "LEFT",
            leftAt: now,
            attendanceDurationSeconds: (p.attendanceDurationSeconds || 0) + extra,
          },
        });
      }),
    ]);

    const formatted = await formatMeetingDetails(updatedMeeting, actorId);
    const eventName = targetStatus === "CANCELLED" ? "meeting:cancelled" : "meeting:ended";
    await emitToMeetingParticipants(meetingId, eventName, formatted);
    await revokeMeetingGuestSessions(io, meetingId);
    if (updatedMeeting.livekitRoomName) {
      await closeLiveKitRoom(updatedMeeting.livekitRoomName);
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
    if (!participant || (participant.role !== "HOST" && participant.role !== "CO_HOST")) {
      return res.status(403).json({ message: "Only host and co-hosts can view attendance" });
    }

    const formatted = await formatMeetingDetails(meeting, userId);
    return res.status(200).json({
      meetingId: String(meeting.id),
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
