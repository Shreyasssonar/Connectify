import Conversation, { MAX_PINNED_MESSAGES } from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { getUserRoom, io, presenceManager } from "../lib/socket.js";
import { canPinMessagesInGroup } from "../lib/groupPermissions.js";
import {
  emitToConversationMembers,
  isValidObjectId,
  markMessagesReadForUser,
  requireActiveMembership,
} from "./conversation.controller.js";

const DEFAULT_DELETE_WINDOW_MS = 15 * 60 * 1000;

function getDeleteWindowMs() {
  const parsed = Number.parseInt(process.env.MESSAGE_DELETE_WINDOW_MS || "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_DELETE_WINDOW_MS;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasPinPermission(conversation, membership) {
  return canPinMessagesInGroup(conversation, membership);
}

export async function markConversationRead(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = req.user._id;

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
    const userId = req.user._id;
    const emoji = typeof req.body?.emoji === "string" ? req.body.emoji.trim() : "";

    if (!emoji || emoji.length > 16) {
      return res.status(400).json({ message: "Valid emoji is required" });
    }

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await Message.findOne({
      _id: messageId,
      conversationId,
      deletedFor: { $ne: userId },
    });

    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }
    if (message.deletedAt) {
      return res.status(400).json({ message: "Cannot react to a deleted message" });
    }

    const existingIndex = message.reactions.findIndex(
      (r) => String(r.userId) === String(userId),
    );

    if (existingIndex >= 0) {
      if (message.reactions[existingIndex].emoji === emoji) {
        message.reactions.splice(existingIndex, 1);
      } else {
        message.reactions[existingIndex].emoji = emoji;
        message.reactions[existingIndex].reactedAt = new Date();
      }
    } else {
      message.reactions.push({ userId, emoji, reactedAt: new Date() });
    }

    await message.save();

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      reactions: message.reactions,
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
    const userId = req.user._id;

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await Message.findOne({ _id: messageId, conversationId });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    message.reactions = message.reactions.filter((r) => String(r.userId) !== String(userId));
    await message.save();

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      reactions: message.reactions,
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
    const userId = req.user._id;
    const nextText = typeof req.body?.text === "string" ? req.body.text.trim() : "";

    if (!nextText || nextText.length > 5000) {
      return res.status(400).json({ message: "Message text must be between 1 and 5000 characters" });
    }

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await Message.findOne({ _id: messageId, conversationId });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }
    if (message.deletedAt) {
      return res.status(400).json({ message: "Cannot edit a deleted message" });
    }
    if (String(message.senderId) !== String(userId)) {
      return res.status(403).json({ message: "You can only edit your own messages" });
    }

    message.text = nextText;
    message.editedAt = new Date();
    await message.save();

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      text: message.text,
      editedAt: message.editedAt,
    };

    await emitToConversationMembers(conversationId, "message:updated", payload);
    return res.status(200).json(message);
  } catch (error) {
    console.error("Error in editMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = req.user._id;
    const scope = req.query.scope === "me" ? "me" : "everyone";

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await Message.findOne({ _id: messageId, conversationId });
    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    if (scope === "me") {
      if (!message.deletedFor.some((id) => String(id) === String(userId))) {
        message.deletedFor.push(userId);
        await message.save();
      }

      const payload = {
        conversationId: String(conversationId),
        messageId: String(messageId),
        scope: "me",
      };
      io.to(getUserRoom(userId)).emit("message:deleted", payload);
      return res.status(200).json(payload);
    }

    const isSender = String(message.senderId) === String(userId);
    const isAdmin =
      membership.role === "ADMIN" ||
      (Array.isArray(conversation.admins) &&
        conversation.admins.some((id) => String(id) === String(userId)));

    if (!isSender && !isAdmin) {
      return res.status(403).json({ message: "Not authorized to delete this message for everyone" });
    }

    if (isSender && !isAdmin) {
      const ageMs = Date.now() - new Date(message.createdAt).getTime();
      if (ageMs > getDeleteWindowMs()) {
        return res.status(403).json({
          message: "Time limit exceeded for deleting this message for everyone",
        });
      }
    }

    if (!message.deletedAt) {
      message.deletedAt = new Date();
      message.deletedBy = userId;
      message.text = "";
      message.image = undefined;
      message.video = undefined;
      message.reactions = [];
      await message.save();
    }

    const payload = {
      conversationId: String(conversationId),
      messageId: String(messageId),
      scope: "everyone",
      deletedAt: message.deletedAt,
      deletedBy: String(userId),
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
    const senderId = req.user._id;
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

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const sourceMessage = await Message.findOne({
      _id: messageId,
      conversationId,
      deletedAt: null,
      deletedFor: { $ne: senderId },
    }).lean();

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

    const originalSender = await User.findById(sourceMessage.senderId)
      .select("fullName")
      .lean();

    const forwardedMessages = [];

    for (const targetId of targetConversationIds) {
      const targetMembers = await ConversationMember.find({
        conversationId: targetId,
        isActive: true,
      })
        .select("userId")
        .lean();

      const now = new Date();
      const deliveredTo = targetMembers
        .map((m) => String(m.userId))
        .filter((id) => id !== String(senderId) && presenceManager.isUserOnline(id))
        .map((id) => ({ userId: id, deliveredAt: now }));

      const created = await Message.create({
        conversationId: targetId,
        senderId,
        text: sourceMessage.text,
        image: sourceMessage.image,
        video: sourceMessage.video,
        messageType: sourceMessage.messageType || "TEXT",
        status: deliveredTo.length > 0 ? "DELIVERED" : "SENT",
        deliveredTo,
        forwardedFrom: {
          messageId: sourceMessage._id,
          conversationId: sourceMessage.conversationId,
          senderId: sourceMessage.senderId,
          senderName: originalSender?.fullName || "Unknown",
        },
      });

      await Conversation.updateOne(
        { _id: targetId },
        { $set: { lastMessage: created._id, lastMessageAt: created.createdAt } },
      );

      const targetRooms = targetMembers.map((m) => getUserRoom(m.userId));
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
    const userId = req.user._id;

    const { conversation, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    await conversation.populate({
      path: "pinnedMessages.messageId",
      select: "_id text image video messageType senderId createdAt deletedAt",
    });

    const pins = (conversation.pinnedMessages || []).filter((p) => p.messageId);
    return res.status(200).json({ pinnedMessages: pins });
  } catch (error) {
    console.error("Error in getPinnedMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function pinMessage(req, res) {
  try {
    const { conversationId, messageId } = req.params;
    const userId = req.user._id;

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!hasPinPermission(conversation, membership, userId)) {
      return res.status(403).json({ message: "Only admins can pin messages in this group" });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    const message = await Message.findOne({
      _id: messageId,
      conversationId,
      deletedAt: null,
    }).lean();

    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    const existing = (conversation.pinnedMessages || []).some(
      (p) => String(p.messageId) === String(messageId),
    );
    if (existing) {
      return res.status(409).json({ message: "Message is already pinned" });
    }

    if ((conversation.pinnedMessages || []).length >= MAX_PINNED_MESSAGES) {
      return res.status(400).json({
        message: `Maximum of ${MAX_PINNED_MESSAGES} pinned messages per conversation reached`,
      });
    }

    conversation.pinnedMessages.push({
      messageId,
      pinnedBy: userId,
      pinnedAt: new Date(),
    });
    await conversation.save();

    await conversation.populate({
      path: "pinnedMessages.messageId",
      select: "_id text image video messageType senderId createdAt deletedAt",
    });

    const payload = {
      conversationId: String(conversationId),
      pinnedMessages: conversation.pinnedMessages,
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
    const userId = req.user._id;

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!hasPinPermission(conversation, membership, userId)) {
      return res.status(403).json({ message: "Only admins can unpin messages in this group" });
    }

    if (!isValidObjectId(messageId)) {
      return res.status(400).json({ message: "Invalid message ID" });
    }

    conversation.pinnedMessages = (conversation.pinnedMessages || []).filter(
      (p) => String(p.messageId) !== String(messageId),
    );
    await conversation.save();

    await conversation.populate({
      path: "pinnedMessages.messageId",
      select: "_id text image video messageType senderId createdAt deletedAt",
    });

    const payload = {
      conversationId: String(conversationId),
      pinnedMessages: conversation.pinnedMessages,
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
    const userId = req.user._id;
    const queryText = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const conversationId =
      typeof req.query.conversationId === "string" ? req.query.conversationId.trim() : "";
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const skip = (page - 1) * limit;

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
      const memberships = await ConversationMember.find({
        userId,
        isActive: true,
      })
        .select("conversationId")
        .lean();
      allowedConversationIds = memberships.map((m) => m.conversationId);
    }

    if (allowedConversationIds.length === 0) {
      return res.status(200).json({
        results: [],
        pagination: { page, limit, total: 0, hasMore: false },
      });
    }

    const filter = {
      conversationId: { $in: allowedConversationIds },
      deletedAt: null,
      deletedFor: { $ne: userId },
      text: { $regex: escapeRegex(queryText), $options: "i" },
    };

    const [total, results] = await Promise.all([
      Message.countDocuments(filter),
      Message.find(filter)
        .populate("senderId", "_id fullName email profilePic")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    return res.status(200).json({
      results,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + results.length < total,
      },
    });
  } catch (error) {
    console.error("Error in searchMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
