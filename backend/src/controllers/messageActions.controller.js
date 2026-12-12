import prisma from "../lib/prisma.js";
import { getUserRoom, io, presenceManager } from "../lib/socket.js";
import { canPinMessagesInGroup } from "../lib/groupPermissions.js";
import { isValidId } from "../lib/id.js";
import {
  emitToConversationMembers,
  markMessagesReadForUser,
  requireActiveMembership,
} from "./conversation.controller.js";
import { formatMessage, getActiveMemberIds } from "../services/conversation.service.js";
import {
  createMessage,
  getPinnedMessagesForConversation,
  pinMessageInConversation,
  removeUserReaction,
  searchConversationMessages,
  toggleMessageReaction,
  unpinMessageInConversation,
} from "../services/message.service.js";

const DEFAULT_DELETE_WINDOW_MS = 5 * 60 * 1000;

function getDeleteWindowMs() {
  const parsed = Number.parseInt(process.env.MESSAGE_DELETE_WINDOW_MS || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DELETE_WINDOW_MS;
}

export async function markConversationRead(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = String(req.user._id);

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const updates = await markMessagesReadForUser(conversationId, userId);
    return res.status(200).json({ updatedCount: updates.length });
  } catch (error) {
    console.error("Error in markConversationRead:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function reactToMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);
    const emoji = typeof req.body?.emoji === "string" ? req.body.emoji.trim() : "";

    if (!emoji || emoji.length > 16) {
      return res.status(400).json({ message: "Valid emoji is required" });
    }

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await prisma.message.findFirst({
      where: {
        id: messageId,
        conversationId,
        NOT: { deletedForUserIds: { has: userId } },
        deletions: { none: { userId } },
      },
      select: { id: true, deletedAt: true },
    });

    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }
    if (message.deletedAt) {
      return res.status(400).json({ message: "Cannot react to a deleted message" });
    }

    const reactions = await toggleMessageReaction(messageId, userId, emoji);
    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      reactions,
    };

    await emitToConversationMembers(conversationId, "message:reaction", payload);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Error in reactToMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function removeReaction(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await prisma.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true },
    });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    const reactions = await removeUserReaction(messageId, userId);
    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      reactions,
    };

    await emitToConversationMembers(conversationId, "message:reaction", payload);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Error in removeReaction:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function editMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);
    const nextText = typeof req.body?.text === "string" ? req.body.text.trim() : "";

    if (!nextText || nextText.length > 5000) {
      return res.status(400).json({ message: "Message text must be between 1 and 5000 characters" });
    }

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await prisma.message.findFirst({
      where: { id: messageId, conversationId },
    });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }
    if (message.deletedAt) {
      return res.status(400).json({ message: "Cannot edit a deleted message" });
    }
    if (String(message.senderId) !== userId) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: { text: nextText, editedAt: new Date() },
    });

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      text: updated.text,
      editedAt: updated.editedAt,
    };

    await emitToConversationMembers(conversationId, "message:updated", payload);
    return res.status(200).json(formatMessage(updated));
  } catch (error) {
    console.error("Error in editMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);
    const scope = req.query.scope === "me" ? "me" : "everyone";

    const { errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await prisma.message.findFirst({
      where: { id: messageId, conversationId },
    });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    if (scope === "me") {
      await prisma.messageDeletion.upsert({
        where: {
          messageId_userId: { messageId, userId },
        },
        update: {},
        create: { messageId, userId },
      });

      const payload = {
        conversationId: String(conversationId),
        messageId: String(messageId),
        scope: "me",
      };
      io.to(getUserRoom(userId)).emit("message:deleted", payload);
      return res.status(200).json(payload);
    }

    const isSender = String(message.senderId) === userId;
    if (!isSender) {
      return res.status(403).json({
        message: "Only the original sender can delete this message for everyone",
      });
    }

    const windowMs = getDeleteWindowMs();
    const ageMs = Date.now() - new Date(message.createdAt).getTime();
    if (ageMs > windowMs) {
      return res.status(403).json({
        message: "Delete for everyone is only available within 5 minutes of sending",
      });
    }

    let deletedAt = message.deletedAt;
    if (!deletedAt) {
      const now = new Date();
      const cutoff = new Date(now.getTime() - windowMs);
      const updated = await prisma.$transaction(async (tx) => {
        const resUpdate = await tx.message.updateMany({
          where: {
            id: messageId,
            conversationId,
            senderId: userId,
            deletedAt: null,
            createdAt: { gte: cutoff },
          },
          data: {
            deletedAt: now,
            deletedById: userId,
            text: "",
            image: null,
            video: null,
            audio: null,
            audioMimeType: null,
            audioSize: null,
            audioDuration: null,
            fileUrl: null,
            fileName: null,
            fileMimeType: null,
            fileSize: null,
          },
        });
        if (resUpdate.count > 0) {
          await tx.messageReaction.deleteMany({ where: { messageId } });
          await tx.messageAttachment.deleteMany({ where: { messageId } });
        }
        return resUpdate.count;
      });

      if (updated === 0) {
        const latest = await prisma.message.findUnique({
          where: { id: messageId },
          select: { deletedAt: true },
        });
        if (latest?.deletedAt) {
          deletedAt = latest.deletedAt;
        } else {
          return res.status(403).json({
            message: "Delete for everyone is only available within 5 minutes of sending",
          });
        }
      } else {
        deletedAt = now;
      }
    }

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      scope: "everyone",
      deletedAt,
      deletedBy: userId,
    };

    await emitToConversationMembers(conversationId, "message:deleted", payload);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Error in deleteMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function forwardMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const senderId = String(req.user._id);
    const targetConversationIds = Array.isArray(req.body?.targetConversationIds)
      ? [...new Set(req.body.targetConversationIds.map((id) => String(id).trim()).filter(Boolean))]
      : [];

    if (targetConversationIds.length === 0 || targetConversationIds.length > 10) {
      return res
        .status(400)
        .json({ message: "Provide between 1 and 10 target conversation IDs" });
    }

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, senderId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const sourceMessage = await prisma.message.findFirst({
      where: {
        id: messageId,
        conversationId,
        deletedAt: null,
        NOT: { deletedForUserIds: { has: senderId } },
      },
      include: { sender: { select: { fullName: true } } },
    });

    if (!sourceMessage) {
      return res.status(404).json({ message: "Source message not found or unavailable" });
    }

    for (const targetId of targetConversationIds) {
      const targetCheck = await requireActiveMembership(targetId, senderId);
      if (targetCheck.errorStatus) {
        return res.status(targetCheck.errorStatus).json({
          message: `Cannot forward to ${targetId}: ${targetCheck.errorMessage}`,
        });
      }
    }

    const forwardedMessages = [];

    for (const targetId of targetConversationIds) {
      const targetMemberIds = await getActiveMemberIds(targetId);
      const deliveredUserIds = targetMemberIds.filter(
        (id) => String(id) !== senderId && presenceManager.isUserOnline(id),
      );

      const created = await createMessage({
        conversationId: targetId,
        senderId,
        text: sourceMessage.text,
        image: sourceMessage.image,
        video: sourceMessage.video,
        messageType: sourceMessage.messageType || "TEXT",
        deliveredUserIds,
        forwardedFrom: {
          messageId: sourceMessage.id,
          conversationId: sourceMessage.conversationId,
          senderId: sourceMessage.senderId,
          senderName: sourceMessage.sender?.fullName || "Unknown",
        },
      });

      const targetRooms = targetMemberIds.map((id) => getUserRoom(id));
      if (targetRooms.length > 0) {
        io.to(targetRooms).emit("newMessage", created);
      }

      forwardedMessages.push(created);
    }

    return res.status(201).json({ forwardedMessages });
  } catch (error) {
    console.error("Error in forwardMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getPinnedMessages(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = String(req.user._id);

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const pinnedMessages = await getPinnedMessagesForConversation(conversationId);
    return res.status(200).json({ pinnedMessages });
  } catch (error) {
    console.error("Error in getPinnedMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function pinMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!canPinMessagesInGroup(conversation, membership)) {
      return res.status(403).json({ message: "Only admins can pin messages in this group" });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await prisma.message.findFirst({
      where: { id: messageId, conversationId, deletedAt: null },
      select: { id: true },
    });

    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    const result = await pinMessageInConversation(conversationId, messageId, userId);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({ message: result.errorMessage });
    }

    const payload = {
      conversationId: String(conversationId),
      pinnedMessages: result.pinnedMessages,
    };

    await emitToConversationMembers(conversationId, "conversation:pins-updated", payload);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Error in pinMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function unpinMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = String(req.user._id);

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!canPinMessagesInGroup(conversation, membership)) {
      return res.status(403).json({ message: "Only admins can unpin messages in this group" });
    }

    if (!isValidId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const pinnedMessages = await unpinMessageInConversation(conversationId, messageId);
    const payload = {
      conversationId: String(conversationId),
      pinnedMessages,
    };

    await emitToConversationMembers(conversationId, "conversation:pins-updated", payload);
    return res.status(200).json(payload);
  } catch (error) {
    console.error("Error in unpinMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function searchMessages(req, res) {
  try {
    const userId = String(req.user._id);
    const queryText = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const conversationId =
      typeof req.query.conversationId === "string" ? req.query.conversationId.trim() : "";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));

    if (!queryText) {
      return res.status(400).json({ message: "Search query 'q' is required" });
    }

    let allowedConversationIds = [];
    if (conversationId) {
      const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
      if (errorStatus) {
        return res.status(errorStatus).json({ message: errorMessage });
      }
      allowedConversationIds = [conversationId];
    } else {
      const memberships = await prisma.conversationMember.findMany({
        where: { userId, isActive: true },
        select: { conversationId: true },
      });
      allowedConversationIds = memberships.map((m) => m.conversationId);
    }

    if (allowedConversationIds.length === 0) {
      return res.status(200).json({
        results: [],
        pagination: { page, limit, total: 0, hasMore: false },
      });
    }

    const result = await searchConversationMessages({
      allowedConversationIds,
      userId,
      queryText,
      page,
      limit,
    });

    return res.status(200).json(result);
  } catch (error) {
    console.error("Error in searchMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
