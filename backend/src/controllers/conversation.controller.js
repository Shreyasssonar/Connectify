import mongoose from "mongoose";
import Conversation, { buildDirectConversationKey } from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import Message from "../models/message.model.js";
import User from "../models/user.model.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io, presenceManager } from "../lib/socket.js";
import { canSendMessagesInGroup } from "../lib/groupPermissions.js";

export function isValidObjectId(id) {
  return mongoose.Types.ObjectId.isValid(id);
}

export async function requireActiveMembership(conversationId, userId) {
  if (!isValidObjectId(conversationId)) {
    return { errorStatus: 400, errorMessage: "Invalid conversation ID" };
  }

  const conversation = await Conversation.findOne({ _id: conversationId, isActive: true });
  if (!conversation) {
    return { errorStatus: 404, errorMessage: "Conversation not found" };
  }

  const membership = await ConversationMember.findOne({
    conversationId,
    userId,
    isActive: true,
  });

  if (!membership) {
    return { errorStatus: 403, errorMessage: "Access denied: not a conversation member" };
  }

  return { conversation, membership };
}

export async function emitToConversationMembers(
  conversationId,
  event,
  payload,
  { exceptSocketId = "", excludeUserId = null } = {},
) {
  const activeMembers = await ConversationMember.find({
    conversationId,
    isActive: true,
  })
    .select("userId")
    .lean();

  const targetRooms = activeMembers
    .map((m) => String(m.userId))
    .filter((id) => !excludeUserId || id !== String(excludeUserId))
    .map((id) => getUserRoom(id));

  if (targetRooms.length === 0) return;

  const emitter = exceptSocketId ? io.to(targetRooms).except(exceptSocketId) : io.to(targetRooms);
  emitter.emit(event, payload);
}

export async function markMessagesReadForUser(conversationId, userId) {
  const now = new Date();
  const unreadMessages = await Message.find({
    conversationId,
    senderId: { $ne: userId },
    deletedAt: null,
    deletedFor: { $ne: userId },
    "readBy.userId": { $ne: userId },
  })
    .select("_id status deliveredTo readBy")
    .lean();

  if (unreadMessages.length === 0) {
    await ConversationMember.updateOne(
      { conversationId, userId, isActive: true },
      { $set: { lastReadAt: now } },
    );
    return [];
  }

  const messageIds = unreadMessages.map((m) => m._id);

  await Promise.all([
    Message.updateMany(
      { _id: { $in: messageIds } },
      {
        $set: { status: "READ" },
        $push: { readBy: { userId, readAt: now } },
      },
    ),
    ConversationMember.updateOne(
      { conversationId, userId, isActive: true },
      { $set: { lastReadAt: now } },
    ),
  ]);

  const statusUpdates = messageIds.map((messageId) => ({
    messageId: String(messageId),
    status: "READ",
    readByEntry: { userId: String(userId), readAt: now.toISOString() },
  }));

  await emitToConversationMembers(conversationId, "message:status", {
    conversationId: String(conversationId),
    updates: statusUpdates,
  });

  return statusUpdates;
}

async function formatConversation(conversationDoc, memberDocs, unreadCount = 0) {
  const conv = conversationDoc.toObject ? conversationDoc.toObject() : conversationDoc;
  const members = memberDocs.map((m) => {
    const memberObj = m.toObject ? m.toObject() : m;
    const user = memberObj.userId || {};
    return {
      _id: user._id || memberObj.userId,
      fullName: user.fullName || "",
      email: user.email || "",
      profilePic: user.profilePic || "",
      role: memberObj.role,
      joinedAt: memberObj.joinedAt,
      lastReadAt: memberObj.lastReadAt,
    };
  });

  return {
    ...conv,
    members,
    unreadCount,
  };
}

/**
 * Finds or creates a DIRECT conversation between two users without creating duplicates.
 */
export async function findOrCreateDirectConversation(myId, targetUserId) {
  const directKey = buildDirectConversationKey(myId, targetUserId);

  let conversation = await Conversation.findOne({
    directKey,
    type: "DIRECT",
    isActive: true,
  }).populate("lastMessage");

  let created = false;

  if (!conversation) {
    try {
      conversation = await Conversation.create({
        type: "DIRECT",
        directKey,
        createdBy: myId,
        admins: [],
        isActive: true,
      });
      created = true;
    } catch (error) {
      if (error?.code === 11000) {
        conversation = await Conversation.findOne({
          directKey,
          type: "DIRECT",
          isActive: true,
        }).populate("lastMessage");
      } else {
        throw error;
      }
    }
  }

  await Promise.all([
    ConversationMember.updateOne(
      { conversationId: conversation._id, userId: myId },
      { $setOnInsert: { role: "MEMBER", joinedAt: new Date() }, $set: { isActive: true } },
      { upsert: true },
    ),
    ConversationMember.updateOne(
      { conversationId: conversation._id, userId: targetUserId },
      { $setOnInsert: { role: "MEMBER", joinedAt: new Date() }, $set: { isActive: true } },
      { upsert: true },
    ),
  ]);

  const members = await ConversationMember.find({
    conversationId: conversation._id,
    isActive: true,
  }).populate("userId", "-clerkId");

  return { conversation, members, created };
}

export async function getConversations(req, res) {
  try {
    const userId = req.user._id;

    const myMemberships = await ConversationMember.find({
      userId,
      isActive: true,
      isArchived: false,
    }).lean();

    if (myMemberships.length === 0) {
      return res.status(200).json([]);
    }

    const conversationIds = myMemberships.map((m) => m.conversationId);
    const membershipByConvId = new Map(
      myMemberships.map((m) => [String(m.conversationId), m]),
    );

    const [conversations, allMembers] = await Promise.all([
      Conversation.find({ _id: { $in: conversationIds }, isActive: true })
        .populate("lastMessage")
        .sort({ lastMessageAt: -1, updatedAt: -1 })
        .lean(),
      ConversationMember.find({ conversationId: { $in: conversationIds }, isActive: true })
        .populate("userId", "-clerkId")
        .lean(),
    ]);

    const membersByConvId = new Map();
    for (const member of allMembers) {
      const key = String(member.conversationId);
      if (!membersByConvId.has(key)) membersByConvId.set(key, []);
      membersByConvId.get(key).push(member);
    }

    const formatted = await Promise.all(
      conversations.map(async (conv) => {
        const key = String(conv._id);
        const myMembership = membershipByConvId.get(key);
        const unreadCount = await Message.countDocuments({
          conversationId: conv._id,
          senderId: { $ne: userId },
          deletedAt: null,
          deletedFor: { $ne: userId },
          createdAt: { $gt: myMembership?.lastReadAt || new Date(0) },
        });

        return formatConversation(conv, membersByConvId.get(key) || [], unreadCount);
      }),
    );

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getConversations:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function createOrGetDirectConversation(req, res) {
  try {
    const myId = req.user._id;
    const { userId: targetUserId } = req.params;

    if (!isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    if (String(myId) === String(targetUserId)) {
      return res.status(400).json({ message: "Cannot create a direct conversation with yourself" });
    }

    const targetUser = await User.findById(targetUserId).select("_id isActive blockedUsers");
    if (!targetUser || targetUser.isActive === false) {
      return res.status(404).json({ message: "User not found" });
    }

    const iBlockedTarget =
      Array.isArray(req.user.blockedUsers) &&
      req.user.blockedUsers.some((id) => String(id) === String(targetUserId));
    const targetBlockedMe =
      Array.isArray(targetUser.blockedUsers) &&
      targetUser.blockedUsers.some((id) => String(id) === String(myId));

    if (iBlockedTarget || targetBlockedMe) {
      return res.status(403).json({ message: "Cannot start a conversation with this user" });
    }

    const { conversation, members, created } = await findOrCreateDirectConversation(
      myId,
      targetUserId,
    );

    const formatted = await formatConversation(conversation, members, 0);
    return res.status(created ? 201 : 200).json(formatted);
  } catch (error) {
    console.error("Error in createOrGetDirectConversation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationById(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = req.user._id;

    const { conversation, membership, errorStatus, errorMessage } = await requireActiveMembership(
      conversationId,
      userId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    await conversation.populate("lastMessage");
    const members = await ConversationMember.find({
      conversationId,
      isActive: true,
    }).populate("userId", "-clerkId");

    const unreadCount = await Message.countDocuments({
      conversationId,
      senderId: { $ne: userId },
      deletedAt: null,
      deletedFor: { $ne: userId },
      createdAt: { $gt: membership.lastReadAt || new Date(0) },
    });

    const formatted = await formatConversation(conversation, members, unreadCount);
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getConversationById:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationMessages(req, res) {
  try {
    const { conversationId } = req.params;
    const userId = req.user._id;

    const { errorStatus, errorMessage } = await requireActiveMembership(conversationId, userId);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
    const skip = (page - 1) * limit;

    const filter = {
      conversationId,
      deletedFor: { $ne: userId },
    };
    const [total, rawMessages] = await Promise.all([
      Message.countDocuments(filter),
      Message.find(filter)
        .populate("replyTo", "_id text image video messageType senderId deletedAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const messages = rawMessages.reverse();

    // Mark unread messages as read when the user explicitly opens/loads the conversation.
    await markMessagesReadForUser(conversationId, userId);

    return res.status(200).json({
      messages,
      pagination: {
        page,
        limit,
        total,
        hasMore: skip + messages.length < total,
      },
    });
  } catch (error) {
    console.error("Error in getConversationMessages:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendConversationMessage(req, res) {
  try {
    const { conversationId } = req.params;
    const senderId = req.user._id;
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
      return res.status(403).json({ message: "Only admins and owners can send messages in this group" });
    }

    if (replyToId) {
      if (!isValidObjectId(replyToId)) {
        return res.status(400).json({ message: "Invalid replyTo message ID" });
      }
      const parentMessage = await Message.findOne({
        _id: replyToId,
        conversationId,
      })
        .select("_id")
        .lean();

      if (!parentMessage) {
        return res
          .status(400)
          .json({ message: "Referenced reply message does not belong to this conversation" });
      }
    }

    let imageUrl;
    let videoUrl;
    let messageType = "TEXT";

    if (req.file) {
      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }

      const url = await uploadChatMedia(req.file);
      if (req.file.mimetype.startsWith("video/")) {
        videoUrl = url;
        messageType = "VIDEO";
      } else {
        imageUrl = url;
        messageType = "IMAGE";
      }
    }

    if (!rawText && !imageUrl && !videoUrl) {
      return res.status(400).json({ message: "Message text or media is required" });
    }

    const activeMembers = await ConversationMember.find({
      conversationId,
      isActive: true,
    })
      .select("userId")
      .lean();

    const now = new Date();
    const deliveredTo = activeMembers
      .map((m) => String(m.userId))
      .filter((id) => id !== String(senderId) && presenceManager.isUserOnline(id))
      .map((id) => ({ userId: id, deliveredAt: now }));

    const newMessage = await Message.create({
      conversationId,
      senderId,
      text: rawText || undefined,
      image: imageUrl,
      video: videoUrl,
      messageType,
      replyTo: replyToId || null,
      status: deliveredTo.length > 0 ? "DELIVERED" : "SENT",
      deliveredTo,
    });

    const populatedMessage = await Message.findById(newMessage._id)
      .populate("replyTo", "_id text image video messageType senderId deletedAt")
      .lean();

    await Promise.all([
      Conversation.updateOne(
        { _id: conversationId },
        { $set: { lastMessage: newMessage._id, lastMessageAt: newMessage.createdAt } },
      ),
      ConversationMember.updateOne(
        { conversationId, userId: senderId, isActive: true },
        { $set: { lastReadAt: newMessage.createdAt } },
      ),
    ]);

    const memberRooms = activeMembers.map((m) => getUserRoom(m.userId));
    const senderSocketId =
      typeof req.headers["x-socket-id"] === "string" ? req.headers["x-socket-id"].trim() : "";

    if (memberRooms.length > 0) {
      const emitter = senderSocketId ? io.to(memberRooms).except(senderSocketId) : io.to(memberRooms);
      emitter.emit("newMessage", populatedMessage || newMessage);
    }

    // Automatically stop typing indicator for other members when a message is sent
    const otherRooms = activeMembers
      .map((m) => String(m.userId))
      .filter((id) => id !== String(senderId))
      .map((id) => getUserRoom(id));

    if (otherRooms.length > 0) {
      io.to(otherRooms).emit("typing:stop", {
        conversationId: String(conversationId),
        userId: String(senderId),
      });
    }

    return res.status(201).json(populatedMessage || newMessage);
  } catch (error) {
    console.error("Error in sendConversationMessage:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
