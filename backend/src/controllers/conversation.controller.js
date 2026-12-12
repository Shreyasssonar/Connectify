import prisma from "../lib/prisma.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io, presenceManager } from "../lib/socket.js";
import { canSendMessagesInGroup } from "../lib/groupPermissions.js";
import { isValidId } from "../lib/id.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import { validateUploadFile } from "../middleware/upload.middleware.js";
import { isBidirectionallyBlocked } from "../services/user.service.js";
import {
  findOrCreateDirectConversation,
  formatConversation,
  getActiveMemberIds,
  getConversationDetails,
  getUserConversations,
  requireActiveMembership,
} from "../services/conversation.service.js";
import {
  createMessage,
  getPaginatedMessages,
  markMessagesRead,
} from "../services/message.service.js";

const uploadRateLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });

export {
  findOrCreateDirectConversation,
  requireActiveMembership,
  isValidId as isValidObjectId,
};

export async function emitToConversationMembers(
  conversationId,
  event,
  payload,
  { exceptSocketId = "", excludeUserId = null } = {},
) {
  const memberIds = await getActiveMemberIds(conversationId);
  const targetRooms = memberIds
    .map((id) => String(id))
    .filter((id) => !excludeUserId || id !== String(excludeUserId))
    .map((id) => getUserRoom(id));

  if (targetRooms.length === 0) return;

  const emitter = exceptSocketId ? io.to(targetRooms).except(exceptSocketId) : io.to(targetRooms);
  emitter.emit(event, payload);
}

export async function markMessagesReadForUser(conversationId, userId) {
  const statusUpdates = await markMessagesRead(conversationId, String(userId));
  if (statusUpdates.length > 0) {
    await emitToConversationMembers(conversationId, "message:status", {
      conversationId: String(conversationId),
      updates: statusUpdates,
    });
  }
  return statusUpdates;
}

export async function getConversations(req, res) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const formatted = await getUserConversations(String(req.user._id), { page, limit });
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getConversations:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function createOrGetDirectConversation(req, res) {
  try {
    const myId = String(req.user._id);
    const { userId: targetUserId } = req.params;

    if (!isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    if (myId === String(targetUserId)) {
      return res.status(400).json({ message: "Cannot create a direct conversation with yourself" });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, isActive: true },
    });
    if (!targetUser || targetUser.isActive === false) {
      return res.status(404).json({ message: "User not found" });
    }

    if (await isBidirectionallyBlocked(myId, targetUserId)) {
      return res.status(403).json({ message: "Cannot start a conversation with this user" });
    }

    const { conversation, members, created } = await findOrCreateDirectConversation(
      myId,
      targetUserId,
    );

    const formatted = formatConversation(conversation, members, 0);
    return res.status(created ? 201 : 200).json(formatted);
  } catch (error) {
    console.error("Error in createOrGetDirectConversation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationById(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = String(req.user._id);

    const { membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const formatted = await getConversationDetails(conversationId, userId, membership);
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getConversationById:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteConversationForUser(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = String(req.user._id);

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    await prisma.conversationMember.update({
      where: {
        conversationId_userId: { conversationId, userId },
      },
      data: { isArchived: true },
    });

    io.to(getUserRoom(userId)).emit("conversation:deleted", {
      conversationId: String(conversationId),
    });

    return res.status(200).json({
      conversationId: String(conversationId),
      archived: true,
    });
  } catch (error) {
    console.error("Error in deleteConversationForUser:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationMessages(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = String(req.user._id);

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));

    const result = await getPaginatedMessages(conversationId, userId, { page, limit });
    await markMessagesReadForUser(conversationId, userId);

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in getConversationMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendConversationMessage(req, res) {
  try {
    const { conversationId } = req.params;
    const senderId = String(req.user._id);
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    const replyToId = typeof req.body?.replyTo === "string" ? req.body.replyTo.trim() : "";

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      senderId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!canSendMessagesInGroup(conversation, membership)) {
      return res
        .status(403)
        .json({ message: "Only admins and owners can send messages in this group" });
    }

    if (replyToId) {
      if (!isValidId(replyToId)) {
        return res.status(400).json({ message: "Invalid replyTo message ID" });
      }
      const parentMessage = await prisma.message.findFirst({
        where: { id: replyToId, conversationId },
        select: { id: true },
      });

      if (!parentMessage) {
        return res
          .status(400)
          .json({ message: "Referenced reply message does not belong to this conversation" });
      }
    }

    let imageUrl;
    let videoUrl;
    let audioUrl;
    let audioMimeType = null;
    let audioSize = null;
    let audioDuration = null;
    let fileUrl;
    let fileName = null;
    let fileMimeType = null;
    let fileSize = null;
    let messageType = "TEXT";

    if (req.file) {
      if (!uploadRateLimiter.isAllowed(senderId)) {
        return res.status(429).json({ message: "Too many media uploads. Please wait a moment." });
      }

      const validation = validateUploadFile(req.file);
      if (!validation.valid) {
        return res.status(400).json({ message: validation.error });
      }

      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }

      const url = await uploadChatMedia(req.file);
      if (validation.category === "VIDEO") {
        videoUrl = url;
        messageType = "VIDEO";
      } else if (validation.category === "AUDIO") {
        audioUrl = url;
        audioMimeType = validation.mimeType;
        audioSize = validation.fileSize;
        const parsedDuration = Number.parseInt(req.body?.audioDuration, 10);
        audioDuration = Number.isFinite(parsedDuration)
          ? Math.max(0, Math.min(3600, parsedDuration))
          : null;
        messageType = "AUDIO";
      } else if (validation.category === "FILE") {
        fileUrl = url;
        fileName = validation.safeFileName;
        fileMimeType = validation.mimeType;
        fileSize = validation.fileSize;
        messageType = "FILE";
      } else {
        imageUrl = url;
        messageType = "IMAGE";
      }
    }

    if (!rawText && !imageUrl && !videoUrl && !audioUrl && !fileUrl) {
      return res.status(400).json({ message: "Message text or media is required" });
    }

    const activeMemberIds = await getActiveMemberIds(conversationId);
    const deliveredUserIds = activeMemberIds.filter(
      (id) => String(id) !== senderId && presenceManager.isUserOnline(id),
    );

    const populatedMessage = await createMessage({
      conversationId,
      senderId,
      text: rawText || undefined,
      image: imageUrl,
      video: videoUrl,
      audio: audioUrl,
      audioMimeType,
      audioSize,
      audioDuration,
      fileUrl,
      fileName,
      fileMimeType,
      fileSize,
      messageType,
      replyToId: replyToId || null,
      deliveredUserIds,
    });

    // Resurface conversation for any active member who had previously hidden/archived it
    await prisma.conversationMember.updateMany({
      where: { conversationId, isActive: true, isArchived: true },
      data: { isArchived: false },
    });

    const clientTempId =
      typeof req.headers["x-client-temp-id"] === "string"
        ? req.headers["x-client-temp-id"].trim().slice(0, 80)
        : "";
    const emittedMessage = clientTempId
      ? { ...populatedMessage, clientTempId }
      : populatedMessage;

    const memberRooms = activeMemberIds.map((id) => getUserRoom(id));
    const senderSocketId =
      typeof req.headers["x-socket-id"] === "string" ? req.headers["x-socket-id"].trim() : "";

    if (memberRooms.length > 0) {
      const emitter = senderSocketId ? io.to(memberRooms).except(senderSocketId) : io.to(memberRooms);
      emitter.emit("newMessage", emittedMessage);
    }

    const otherRooms = activeMemberIds
      .filter((id) => String(id) !== senderId)
      .map((id) => getUserRoom(id));

    if (otherRooms.length > 0) {
      io.to(otherRooms).emit("typing:stop", {
        conversationId: String(conversationId),
        userId: senderId,
      });
    }

    return res.status(201).json(emittedMessage);
  } catch (error) {
    console.error("Error in sendConversationMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
