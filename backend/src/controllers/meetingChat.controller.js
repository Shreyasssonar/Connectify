import prisma from "../lib/prisma.js";
import { isValidId } from "../lib/id.js";
import { computeEffectiveGuestPermissions } from "../lib/guestAuth.js";
import { getMeetingGuestRoom } from "../lib/guestSignaling.js";
import { getUserRoom, io } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import { computeEffectiveUserPermissions } from "./livekit.controller.js";

const chatRateLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 10_000 });

function formatMeetingMsg(msg) {
  if (!msg) return null;
  return { ...msg, _id: msg.id };
}

async function emitMeetingChatEvent(meetingId, event, payload) {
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

async function fetchPaginatedMeetingMessages(meetingId, page = 1, limit = 30) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 30));
  const skip = (safePage - 1) * safeLimit;

  const where = { meetingId, deletedAt: null };
  const [total, raw] = await Promise.all([
    prisma.meetingMessage.count({ where }),
    prisma.meetingMessage.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: safeLimit,
    }),
  ]);

  return {
    messages: raw.reverse().map(formatMeetingMsg),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      hasMore: skip + raw.length < total,
    },
  };
}

export async function getUserMeetingChat(req, res) {
  try {
    const { meetingId } = req.params;
    if (!isValidId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await prisma.meetingParticipant.findFirst({
      where: { meetingId, userId: String(req.user._id), status: { not: "REMOVED" } },
    });
    if (!participant) {
      return res.status(403).json({ message: "Not authorized to read meeting chat" });
    }

    const result = await fetchPaginatedMeetingMessages(meetingId, req.query.page, req.query.limit);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in getUserMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendUserMeetingChat(req, res) {
  try {
    const { meetingId } = req.params;
    const user = req.user;
    const userId = String(user._id);
    if (!chatRateLimiter.isAllowed(`user:${userId}`)) {
      return res.status(429).json({ message: "Too many messages; slow down" });
    }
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
    if (["ENDED", "CANCELLED", "EXPIRED"].includes(meeting.status)) {
      return res.status(410).json({ message: "Meeting is no longer active" });
    }

    const perms = computeEffectiveUserPermissions(meeting, participant);
    if (!perms.canChat) {
      return res.status(403).json({ message: "Meeting chat is disabled by the host" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const created = formatMeetingMsg(
      await prisma.meetingMessage.create({
        data: {
          meetingId,
          senderType: "USER",
          senderId: userId,
          senderDisplayName: user.fullName,
          message: text,
        },
      }),
    );

    await emitMeetingChatEvent(meetingId, "meeting:chat-message", created);
    return res.status(201).json(created);
  } catch (error) {
    console.error("Error in sendUserMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function editUserMeetingChat(req, res) {
  try {
    const { meetingId, messageId } = req.params;
    if (!isValidId(meetingId) || !isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const msg = await prisma.meetingMessage.findFirst({
      where: { id: messageId, meetingId, deletedAt: null },
    });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "USER" || msg.senderId !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    const updated = formatMeetingMsg(
      await prisma.meetingMessage.update({
        where: { id: msg.id },
        data: { message: text, editedAt: new Date() },
      }),
    );

    await emitMeetingChatEvent(meetingId, "meeting:chat-message-updated", updated);
    return res.status(200).json(updated);
  } catch (error) {
    console.error("Error in editUserMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteUserMeetingChat(req, res) {
  try {
    const { meetingId, messageId } = req.params;
    if (!isValidId(meetingId) || !isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const userId = String(req.user._id);
    const [meeting, participant, msg] = await Promise.all([
      prisma.meeting.findUnique({ where: { id: meetingId }, select: { settings: true } }),
      prisma.meetingParticipant.findFirst({
        where: { meetingId, userId, status: { not: "REMOVED" } },
      }),
      prisma.meetingMessage.findFirst({
        where: { id: messageId, meetingId, deletedAt: null },
      }),
    ]);

    if (!msg) return res.status(404).json({ message: "Message not found" });

    const isOwner = msg.senderType === "USER" && msg.senderId === userId;
    const isModerator =
      participant?.role === "HOST" ||
      (participant?.role === "CO_HOST" && meeting?.settings?.allowCoHostsToModerate !== false);
    if (!isOwner && !isModerator) {
      return res.status(403).json({ message: "Not authorized to delete this message" });
    }

    await prisma.meetingMessage.update({
      where: { id: msg.id },
      data: { deletedAt: new Date() },
    });

    await emitMeetingChatEvent(meetingId, "meeting:chat-message-deleted", {
      meetingId: String(meetingId),
      messageId: String(messageId),
    });

    return res.status(200).json({ messageId: String(messageId) });
  } catch (error) {
    console.error("Error in deleteUserMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    if (guest.status !== "ADMITTED" && guest.status !== "JOINED") {
      return res.status(403).json({ message: "Waiting for host admission" });
    }

    const result = await fetchPaginatedMeetingMessages(meetingId, req.query.page, req.query.limit);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in getGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    if (!chatRateLimiter.isAllowed(`guest:${guest.guestId}`)) {
      return res.status(429).json({ message: "Too many messages; slow down" });
    }
    if (guest.status !== "ADMITTED" && guest.status !== "JOINED") {
      return res.status(403).json({ message: "Waiting for host admission" });
    }

    const perms = computeEffectiveGuestPermissions(meeting, guest);
    if (!perms.canChat) {
      return res.status(403).json({ message: "Chat is disabled for guests" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const created = formatMeetingMsg(
      await prisma.meetingMessage.create({
        data: {
          meetingId,
          senderType: "GUEST",
          senderId: guest.guestId,
          senderDisplayName: guest.displayName,
          message: text,
        },
      }),
    );

    await emitMeetingChatEvent(meetingId, "meeting:chat-message", created);
    return res.status(201).json(created);
  } catch (error) {
    console.error("Error in sendGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function editGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    const { messageId } = req.params;
    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const msg = await prisma.meetingMessage.findFirst({
      where: { id: messageId, meetingId, deletedAt: null },
    });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "GUEST" || msg.senderId !== guest.guestId) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    const updated = formatMeetingMsg(
      await prisma.meetingMessage.update({
        where: { id: msg.id },
        data: { message: text, editedAt: new Date() },
      }),
    );

    await emitMeetingChatEvent(meetingId, "meeting:chat-message-updated", updated);
    return res.status(200).json(updated);
  } catch (error) {
    console.error("Error in editGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const meetingId = meeting._id || meeting.id;
    const { messageId } = req.params;
    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const msg = await prisma.meetingMessage.findFirst({
      where: { id: messageId, meetingId, deletedAt: null },
    });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "GUEST" || msg.senderId !== guest.guestId) {
      return res.status(403).json({ message: "You can only delete your own messages" });
    }

    await prisma.meetingMessage.update({
      where: { id: msg.id },
      data: { deletedAt: new Date() },
    });

    await emitMeetingChatEvent(meetingId, "meeting:chat-message-deleted", {
      meetingId: String(meetingId),
      messageId: String(messageId),
    });

    return res.status(200).json({ messageId: String(messageId) });
  } catch (error) {
    console.error("Error in deleteGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
