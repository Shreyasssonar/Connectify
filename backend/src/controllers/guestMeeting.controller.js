import crypto from "node:crypto";
import prisma from "../lib/prisma.js";
import { isValidId } from "../lib/id.js";
import { getUserRoom, io } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import {
  computeEffectiveGuestPermissions,
  generateGuestInvitationToken,
  hashMeetingInvitationToken,
  issueGuestToken,
} from "../lib/guestAuth.js";
import {
  disconnectGuestSockets,
  getGuestPersonalRoom,
  getMeetingGuestRoom,
} from "../lib/guestSignaling.js";
import {
  disconnectLiveKitParticipant,
  hasLiveKitConfig,
  updateLiveKitParticipantPermissions,
} from "../lib/livekit.js";
import { buildGuestLiveKitIdentity } from "../lib/livekitToken.js";
import { clearActiveScreenShareIfOwned } from "./meetingModeration.controller.js";

const publicValidationLimiter = new SlidingWindowRateLimiter({ maxRequests: 60, windowMs: 60_000 });
const guestJoinLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });

function sanitizeDisplayName(raw) {
  return String(raw || "")
    .replace(/[<>]/g, "")
    .trim();
}

async function requireHostOrCoHost(meetingId, userId) {
  if (!isValidId(meetingId)) {
    return { errorStatus: 400, errorMessage: "Invalid meeting ID" };
  }
  const [meeting, participant] = await Promise.all([
    prisma.meeting.findUnique({ where: { id: meetingId } }),
    prisma.meetingParticipant.findFirst({
      where: { meetingId, userId: String(userId), status: { not: "REMOVED" } },
    }),
  ]);
  if (!meeting) return { errorStatus: 404, errorMessage: "Meeting not found" };
  if (!participant || (participant.role !== "HOST" && participant.role !== "CO_HOST")) {
    return { errorStatus: 403, errorMessage: "Only host or co-host can manage guests" };
  }
  return { meeting, participant };
}

async function emitToMeetingAdmins(meetingId, event, payload) {
  const admins = await prisma.meetingParticipant.findMany({
    where: {
      meetingId,
      role: { in: ["HOST", "CO_HOST"] },
      status: { not: "REMOVED" },
    },
    select: { userId: true },
  });

  const rooms = admins.map((a) => getUserRoom(a.userId));
  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

async function findValidGuestInvitation(rawToken) {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token || token.length < 16) {
    return { errorStatus: 400, errorMessage: "Invalid invitation token" };
  }

  const tokenHash = hashMeetingInvitationToken(token);
  const invitation = await prisma.meetingInvitation.findFirst({
    where: { tokenHash, type: "GUEST_LINK" },
  });

  if (!invitation) {
    return { errorStatus: 404, errorMessage: "Invitation not found" };
  }
  if (invitation.status === "REVOKED" || invitation.revokedAt) {
    return { errorStatus: 410, errorMessage: "This guest invitation has been revoked" };
  }
  if (invitation.expiresAt && new Date(invitation.expiresAt) <= new Date()) {
    return { errorStatus: 410, errorMessage: "This guest invitation has expired" };
  }
  if (invitation.maxUses !== null && invitation.useCount >= invitation.maxUses) {
    return { errorStatus: 410, errorMessage: "This guest invitation has reached its usage limit" };
  }

  const meeting = await prisma.meeting.findUnique({ where: { id: invitation.meetingId } });
  if (!meeting) {
    return { errorStatus: 404, errorMessage: "Meeting not found" };
  }
  if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
    return { errorStatus: 410, errorMessage: `Meeting has ${meeting.status.toLowerCase()}` };
  }
  if (meeting.settings?.allowGuestJoining === false) {
    return { errorStatus: 403, errorMessage: "Guest joining is disabled for this meeting" };
  }
  if (meeting.isLocked) {
    return { errorStatus: 403, errorMessage: "Meeting is locked by the host" };
  }

  return { invitation, meeting };
}

export async function validateGuestInvitation(req, res) {
  try {
    const ip = req.ip || "unknown";
    if (!publicValidationLimiter.isAllowed(ip)) {
      return res.status(429).json({ message: "Too many requests; please wait" });
    }

    const { meeting, errorStatus, errorMessage } = await findValidGuestInvitation(req.params.token);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const host = await prisma.user.findUnique({
      where: { id: meeting.hostId },
      select: { fullName: true },
    });

    return res.status(200).json({
      valid: true,
      meeting: {
        title: meeting.title,
        description: meeting.description,
        status: meeting.status,
        scheduledStartAt: meeting.scheduledStartAt,
        timezone: meeting.timezone,
        meetingCode: meeting.meetingCode,
        hostName: host?.fullName || "Host",
        requireHostApproval: Boolean(meeting.settings?.requireHostApproval ?? true),
        allowGuestEmail: Boolean(meeting.settings?.allowGuestEmail ?? true),
      },
    });
  } catch (error) {
    console.error("Error in validateGuestInvitation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function joinAsGuest(req, res) {
  try {
    const ip = req.ip || "unknown";
    if (!guestJoinLimiter.isAllowed(ip)) {
      return res.status(429).json({ message: "Too many join attempts; please wait" });
    }

    const { invitation, meeting, errorStatus, errorMessage } = await findValidGuestInvitation(
      req.params.token,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const displayName = sanitizeDisplayName(req.body?.displayName);
    if (!displayName || displayName.length > 80) {
      return res.status(400).json({ message: "Display name must be between 1 and 80 characters" });
    }

    const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return res.status(400).json({ message: "Invalid email format" });
    }

    if (rawEmail) {
      const blocked = await prisma.guestParticipant.findFirst({
        where: { meetingId: meeting.id, email: rawEmail, status: "BLOCKED" },
      });
      if (blocked) {
        return res.status(403).json({ message: "You are blocked from joining this meeting" });
      }
    }

    const activeGuestCount = await prisma.guestParticipant.count({
      where: {
        meetingId: meeting.id,
        status: { in: ["WAITING", "ADMITTED", "JOINED"] },
      },
    });
    const maxGuests = meeting.settings?.maxGuests ?? 50;
    if (activeGuestCount >= maxGuests) {
      return res.status(403).json({ message: "Guest capacity for this meeting has been reached" });
    }

    const requireApproval = Boolean(meeting.settings?.requireHostApproval ?? true);
    const initialStatus = requireApproval ? "WAITING" : "ADMITTED";
    const guestId = crypto.randomUUID();
    const permissions = computeEffectiveGuestPermissions(meeting);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 3600 * 1000);

    const guest = await prisma.$transaction(async (tx) => {
      const created = await tx.guestParticipant.create({
        data: {
          meetingId: meeting.id,
          guestId,
          displayName,
          email: meeting.settings?.allowGuestEmail === false ? "" : rawEmail,
          invitationId: invitation.id,
          status: initialStatus,
          role: "GUEST",
          permissions,
          joinedAt: initialStatus === "ADMITTED" ? now : null,
          lastSeenAt: now,
          tokenVersion: 1,
        },
      });

      await tx.guestSession.create({
        data: {
          guestParticipantId: created.id,
          meetingId: meeting.id,
          tokenVersion: 1,
          expiresAt,
        },
      });

      await tx.meetingInvitation.update({
        where: { id: invitation.id },
        data: { useCount: { increment: 1 } },
      });

      return created;
    });

    const guestToken = issueGuestToken({
      guestId: guest.guestId,
      meetingId: meeting.id,
      tokenVersion: guest.tokenVersion,
    });

    if (initialStatus === "WAITING") {
      await emitToMeetingAdmins(meeting.id, "guest:waiting", {
        meetingId: String(meeting.id),
        guest: {
          guestId: guest.guestId,
          displayName: guest.displayName,
          status: guest.status,
          createdAt: guest.createdAt,
        },
      });
    } else {
      await emitToMeetingAdmins(meeting.id, "guest:participant-joined", {
        meetingId: String(meeting.id),
        guestId: guest.guestId,
        displayName: guest.displayName,
      });
    }

    return res.status(201).json({
      guestToken,
      guest: {
        guestId: guest.guestId,
        displayName: guest.displayName,
        status: guest.status,
        role: guest.role,
        permissions: computeEffectiveGuestPermissions(meeting, guest),
      },
      meeting: {
        _id: String(meeting.id),
        title: meeting.title,
        status: meeting.status,
        timezone: meeting.timezone,
        scheduledStartAt: meeting.scheduledStartAt,
      },
    });
  } catch (error) {
    console.error("Error in joinAsGuest:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGuestSession(req, res) {
  const { guest, meeting } = req;
  const host = await prisma.user.findUnique({
    where: { id: meeting.hostId },
    select: { fullName: true },
  });

  return res.status(200).json({
    guest: {
      guestId: guest.guestId,
      displayName: guest.displayName,
      status: guest.status,
      role: guest.role,
      permissions: computeEffectiveGuestPermissions(meeting, guest),
    },
    meeting: {
      _id: String(meeting.id),
      title: meeting.title,
      status: meeting.status,
      hostName: host?.fullName || "Host",
      timezone: meeting.timezone,
      scheduledStartAt: meeting.scheduledStartAt,
    },
  });
}

export async function refreshGuestSession(req, res) {
  const { guest, meeting } = req;
  if (guest.status === "LEFT" && meeting.settings?.allowGuestRejoining === false) {
    return res.status(403).json({ message: "Rejoining is disabled for guests" });
  }

  const guestToken = issueGuestToken({
    guestId: guest.guestId,
    meetingId: meeting.id,
    tokenVersion: guest.tokenVersion,
  });

  return res.status(200).json({ guestToken });
}

export async function leaveGuestSession(req, res) {
  const { guest, meeting } = req;
  const now = new Date();
  await prisma.$transaction([
    prisma.guestParticipant.update({
      where: { id: guest.id },
      data: {
        status: "LEFT",
        leftAt: now,
        lastSeenAt: now,
        tokenVersion: { increment: 1 },
      },
    }),
    prisma.guestSession.updateMany({
      where: { guestParticipantId: guest.id, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);

  io.to(getMeetingGuestRoom(meeting.id)).emit("guest:participant-left", {
    meetingId: String(meeting.id),
    guestId: guest.guestId,
  });
  await emitToMeetingAdmins(meeting.id, "guest:participant-left", {
    meetingId: String(meeting.id),
    guestId: guest.guestId,
  });

  disconnectGuestSockets(io, guest.guestId);
  return res.status(200).json({ message: "Left meeting" });
}

export async function getGuestSessionParticipants(req, res) {
  const { guest, meeting } = req;
  if (guest.status === "WAITING") {
    return res.status(403).json({ message: "Waiting for host admission" });
  }

  const [authParticipants, guestParticipants] = await Promise.all([
    prisma.meetingParticipant.findMany({
      where: { meetingId: meeting.id, status: { in: ["ACCEPTED", "JOINED"] } },
      include: { user: { select: { id: true, fullName: true, profilePic: true } } },
    }),
    prisma.guestParticipant.findMany({
      where: { meetingId: meeting.id, status: { in: ["ADMITTED", "JOINED"] } },
      select: { guestId: true, displayName: true, role: true, status: true, joinedAt: true },
    }),
  ]);

  const participants = [
    ...authParticipants.map((p) => ({
      id: String(p.user?.id || p.userId),
      displayName: p.user?.fullName || "User",
      avatarUrl: p.user?.profilePic || "",
      participantType: "USER",
      role: p.role,
      status: p.status,
      joinedAt: p.joinedAt,
    })),
    ...guestParticipants.map((g) => ({
      id: g.guestId,
      displayName: g.displayName,
      avatarUrl: "",
      participantType: "GUEST",
      role: "GUEST",
      status: g.status,
      joinedAt: g.joinedAt,
    })),
  ];

  return res.status(200).json({ participants });
}

export async function heartbeatGuestSession(req, res) {
  const { guest } = req;
  const now = new Date();
  await prisma.guestParticipant.update({
    where: { id: guest.id },
    data: { lastSeenAt: now },
  });
  return res.status(200).json({ ok: true, lastSeenAt: now });
}

export async function createGuestInvitationLink(req, res) {
  try {
    const { meetingId } = req.params;
    const actorId = String(req.user._id);
    const { meeting, errorStatus, errorMessage } = await requireHostOrCoHost(meetingId, actorId);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(400).json({ message: "Cannot create invitation for an inactive meeting" });
    }

    const expiresInHours = Math.min(
      720,
      Math.max(1, Number.parseInt(req.body?.expiresInHours, 10) || 168),
    );
    const maxUses =
      req.body?.maxUses !== undefined && req.body?.maxUses !== null && req.body?.maxUses !== ""
        ? Math.max(1, Number.parseInt(req.body.maxUses, 10) || 1)
        : null;

    const { rawToken, tokenHash } = generateGuestInvitationToken();
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    const invitation = await prisma.meetingInvitation.create({
      data: {
        meetingId,
        invitedById: actorId,
        type: "GUEST_LINK",
        tokenHash,
        expiresAt,
        maxUses,
        status: "PENDING",
        emailDeliveryStatus: "SHARE_LINK_ONLY",
      },
    });

    const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
    return res.status(201).json({
      _id: invitation.id,
      token: rawToken,
      shareUrl: `${base}/guest/join/${rawToken}`,
      expiresAt: invitation.expiresAt,
      maxUses: invitation.maxUses,
      useCount: invitation.useCount,
    });
  } catch (error) {
    console.error("Error in createGuestInvitationLink:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGuestInvitationLinks(req, res) {
  try {
    const { meetingId } = req.params;
    const { errorStatus, errorMessage } = await requireHostOrCoHost(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    const invitations = await prisma.meetingInvitation.findMany({
      where: {
        meetingId,
        type: "GUEST_LINK",
        status: { not: "REVOKED" },
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        meetingId: true,
        invitedById: true,
        email: true,
        expiresAt: true,
        status: true,
        emailDeliveryStatus: true,
        type: true,
        maxUses: true,
        useCount: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      invitations: invitations.map((inv) => ({ ...inv, _id: inv.id })),
    });
  } catch (error) {
    console.error("Error in getGuestInvitationLinks:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function revokeGuestInvitationLink(req, res) {
  try {
    const { meetingId, invitationId } = req.params;
    const actorId = String(req.user._id);
    const { errorStatus, errorMessage } = await requireHostOrCoHost(meetingId, actorId);
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });
    if (!isValidId(invitationId)) return res.status(400).json({ message: "Invalid invitationId" });

    const invitation = await prisma.meetingInvitation.findFirst({
      where: { id: invitationId, meetingId, type: "GUEST_LINK" },
    });
    if (!invitation) return res.status(404).json({ message: "Invitation not found" });

    await prisma.meetingInvitation.update({
      where: { id: invitation.id },
      data: { status: "REVOKED", revokedAt: new Date(), revokedById: actorId },
    });

    return res.status(200).json({ message: "Guest invitation revoked" });
  } catch (error) {
    console.error("Error in revokeGuestInvitationLink:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMeetingGuests(req, res) {
  try {
    const { meetingId } = req.params;
    const { errorStatus, errorMessage } = await requireHostOrCoHost(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    const guests = await prisma.guestParticipant.findMany({
      where: { meetingId },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      guests: guests.map((g) => ({ ...g, _id: g.id })),
    });
  } catch (error) {
    console.error("Error in getMeetingGuests:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function admitGuest(req, res) {
  return updateGuestStatusByHost(req, res, "ADMITTED", "guest:admitted");
}

export async function denyGuest(req, res) {
  return updateGuestStatusByHost(req, res, "DENIED", "guest:denied", true);
}

export async function removeGuest(req, res) {
  return updateGuestStatusByHost(req, res, "REMOVED", "guest:removed", true);
}

export async function blockGuest(req, res) {
  return updateGuestStatusByHost(req, res, "BLOCKED", "guest:blocked", true);
}

async function updateGuestStatusByHost(req, res, nextStatus, socketEvent, revokeToken = false) {
  try {
    const { meetingId, guestId } = req.params;
    const { meeting, errorStatus, errorMessage } = await requireHostOrCoHost(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    if (nextStatus === "ADMITTED" && meeting.isLocked) {
      return res.status(403).json({ message: "Unlock the meeting before admitting guests" });
    }

    const guest = await prisma.guestParticipant.findFirst({ where: { meetingId, guestId } });
    if (!guest) return res.status(404).json({ message: "Guest participant not found" });

    const now = new Date();
    const updatedGuest = await prisma.$transaction(async (tx) => {
      const updated = await tx.guestParticipant.update({
        where: { id: guest.id },
        data: {
          status: nextStatus,
          ...(nextStatus === "ADMITTED" && !guest.joinedAt ? { joinedAt: now } : {}),
          ...(nextStatus === "REMOVED" ? { removedAt: now } : {}),
          ...(nextStatus === "BLOCKED" ? { blockedAt: now } : {}),
          ...(revokeToken ? { tokenVersion: { increment: 1 } } : {}),
        },
      });

      if (revokeToken) {
        await tx.guestSession.updateMany({
          where: { guestParticipantId: guest.id, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      return updated;
    });

    const effectivePermissions = computeEffectiveGuestPermissions(meeting, updatedGuest);
    if (revokeToken) {
      const guestIdentity = buildGuestLiveKitIdentity(updatedGuest.guestId);
      if (meeting.livekitRoomName) {
        await disconnectLiveKitParticipant(meeting.livekitRoomName, guestIdentity);
      }
      await clearActiveScreenShareIfOwned(meeting, guestIdentity);
      disconnectGuestSockets(io, updatedGuest.guestId, socketEvent, {
        meetingId: String(meetingId),
        guestId: updatedGuest.guestId,
        status: nextStatus,
      });
    } else {
      io.to(getGuestPersonalRoom(updatedGuest.guestId)).emit(socketEvent, {
        meetingId: String(meetingId),
        guestId: updatedGuest.guestId,
        status: nextStatus,
        permissions: effectivePermissions,
      });
    }

    await emitToMeetingAdmins(meetingId, socketEvent, {
      meetingId: String(meetingId),
      guestId: updatedGuest.guestId,
      displayName: updatedGuest.displayName,
      status: nextStatus,
    });

    return res.status(200).json({ guest: { ...updatedGuest, _id: updatedGuest.id } });
  } catch (error) {
    console.error(`Error in ${socketEvent}:`, error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateGuestSettings(req, res) {
  try {
    const { meetingId } = req.params;
    const { meeting, errorStatus, errorMessage } = await requireHostOrCoHost(
      meetingId,
      String(req.user._id),
    );
    if (errorStatus) return res.status(errorStatus).json({ message: errorMessage });

    const incoming = req.body || {};
    const booleanKeys = [
      "allowGuestJoining",
      "requireHostApproval",
      "allowGuestRejoining",
      "allowGuestChat",
      "allowGuestMicrophone",
      "allowGuestCamera",
      "allowGuestScreenSharing",
      "allowGuestEmail",
    ];

    const nextSettings = { ...(meeting.settings || {}) };
    for (const key of booleanKeys) {
      if (incoming[key] !== undefined) {
        nextSettings[key] = Boolean(incoming[key]);
      }
    }

    if (incoming.maxGuests !== undefined) {
      const parsed = Number.parseInt(incoming.maxGuests, 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
        return res.status(400).json({ message: "maxGuests must be between 1 and 500" });
      }
      nextSettings.maxGuests = parsed;
    }

    const updatedMeeting = await prisma.meeting.update({
      where: { id: meetingId },
      data: { settings: nextSettings },
    });

    const effectivePermissions = computeEffectiveGuestPermissions(updatedMeeting);
    if (updatedMeeting.livekitRoomName && hasLiveKitConfig()) {
      const activeGuests = await prisma.guestParticipant.findMany({
        where: { meetingId, status: { in: ["ADMITTED", "JOINED"] } },
        select: { guestId: true, permissions: true },
      });
      await Promise.all(
        activeGuests.map((g) =>
          updateLiveKitParticipantPermissions(
            updatedMeeting.livekitRoomName,
            buildGuestLiveKitIdentity(g.guestId),
            computeEffectiveGuestPermissions(updatedMeeting, g),
          ).catch(() => {}),
        ),
      );
    }
    io.to(getMeetingGuestRoom(meetingId)).emit("guest:permission-updated", {
      meetingId: String(meetingId),
      permissions: effectivePermissions,
    });

    return res
      .status(200)
      .json({ settings: updatedMeeting.settings, permissions: effectivePermissions });
  } catch (error) {
    console.error("Error in updateGuestSettings:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
