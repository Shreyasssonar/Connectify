import Meeting from "../models/meeting.model.js";
import MeetingMessage from "../models/meetingMessage.model.js";
import MeetingParticipant from "../models/meetingParticipant.model.js";
import { computeEffectiveGuestPermissions } from "../lib/guestAuth.js";
import { getMeetingGuestRoom } from "../lib/guestSignaling.js";
import { getUserRoom, io } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import { isValidObjectId } from "./conversation.controller.js";
import { computeEffectiveUserPermissions } from "./livekit.controller.js";

const chatRateLimiter = new SlidingWindowRateLimiter({ maxRequests: 30, windowMs: 10_000 });

async function emitMeetingChatEvent(meetingId, event, payload) {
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

async function fetchPaginatedMeetingMessages(meetingId, page = 1, limit = 30) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 30));
  const skip = (safePage - 1) * safeLimit;

  const filter = { meetingId, deletedAt: null };
  const [total, raw] = await Promise.all([
    MeetingMessage.countDocuments(filter),
    MeetingMessage.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
  ]);

  return {
    messages: raw.reverse(),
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
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const participant = await MeetingParticipant.findOne({
      meetingId,
      userId: req.user._id,
      status: { $ne: "REMOVED" },
    }).lean();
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
    if (!chatRateLimiter.isAllowed(`user:${user._id}`)) {
      return res.status(429).json({ message: "Too many messages; slow down" });
    }
    if (!isValidObjectId(meetingId)) {
      return res.status(400).json({ message: "Invalid meeting ID" });
    }

    const [meeting, participant] = await Promise.all([
      Meeting.findById(meetingId),
      MeetingParticipant.findOne({ meetingId, userId: user._id, status: { $ne: "REMOVED" } }),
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

    const created = await MeetingMessage.create({
      meetingId,
      senderType: "USER",
      senderId: String(user._id),
      senderDisplayName: user.fullName,
      message: text,
    });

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
    if (!isValidObjectId(meetingId) || !isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const msg = await MeetingMessage.findOne({ _id: messageId, meetingId, deletedAt: null });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "USER" || msg.senderId !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    msg.message = text;
    msg.editedAt = new Date();
    await msg.save();

    await emitMeetingChatEvent(meetingId, "meeting:chat-message-updated", msg);
    return res.status(200).json(msg);
  } catch (error) {
    console.error("Error in editUserMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteUserMeetingChat(req, res) {
  try {
    const { meetingId, messageId } = req.params;
    if (!isValidObjectId(meetingId) || !isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [meeting, participant, msg] = await Promise.all([
      Meeting.findById(meetingId).select("settings").lean(),
      MeetingParticipant.findOne({ meetingId, userId: req.user._id, status: { $ne: "REMOVED" } }),
      MeetingMessage.findOne({ _id: messageId, meetingId, deletedAt: null }),
    ]);

    if (!msg) return res.status(404).json({ message: "Message not found" });

    const isOwner = msg.senderType === "USER" && msg.senderId === String(req.user._id);
    const isModerator =
      participant?.role === "HOST" ||
      (participant?.role === "CO_HOST" && meeting?.settings?.allowCoHostsToModerate !== false);
    if (!isOwner && !isModerator) {
      return res.status(403).json({ message: "Not authorized to delete this message" });
    }

    msg.deletedAt = new Date();
    await msg.save();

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
    if (guest.status !== "ADMITTED" && guest.status !== "JOINED") {
      return res.status(403).json({ message: "Waiting for host admission" });
    }

    const result = await fetchPaginatedMeetingMessages(meeting._id, req.query.page, req.query.limit);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in getGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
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

    const created = await MeetingMessage.create({
      meetingId: meeting._id,
      senderType: "GUEST",
      senderId: guest.guestId,
      senderDisplayName: guest.displayName,
      message: text,
    });

    await emitMeetingChatEvent(meeting._id, "meeting:chat-message", created);
    return res.status(201).json(created);
  } catch (error) {
    console.error("Error in sendGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function editGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const { messageId } = req.params;
    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const text = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!text || text.length > 2000) {
      return res.status(400).json({ message: "Message must be between 1 and 2000 characters" });
    }

    const msg = await MeetingMessage.findOne({
      _id: messageId,
      meetingId: meeting._id,
      deletedAt: null,
    });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "GUEST" || msg.senderId !== guest.guestId) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    msg.message = text;
    msg.editedAt = new Date();
    await msg.save();

    await emitMeetingChatEvent(meeting._id, "meeting:chat-message-updated", msg);
    return res.status(200).json(msg);
  } catch (error) {
    console.error("Error in editGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteGuestMeetingChat(req, res) {
  try {
    const { guest, meeting } = req;
    const { messageId } = req.params;
    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const msg = await MeetingMessage.findOne({
      _id: messageId,
      meetingId: meeting._id,
      deletedAt: null,
    });
    if (!msg) return res.status(404).json({ message: "Message not found" });
    if (msg.senderType !== "GUEST" || msg.senderId !== guest.guestId) {
      return res.status(403).json({ message: "You can only delete your own messages" });
    }

    msg.deletedAt = new Date();
    await msg.save();

    await emitMeetingChatEvent(meeting._id, "meeting:chat-message-deleted", {
      meetingId: String(meeting._id),
      messageId: String(messageId),
    });

    return res.status(200).json({ messageId: String(messageId) });
  } catch (error) {
    console.error("Error in deleteGuestMeetingChat:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
