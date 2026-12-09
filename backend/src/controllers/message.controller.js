import User from "../models/user.model.js";
import Message from "../models/message.model.js";
import Conversation from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io } from "../lib/socket.js";
import { findOrCreateDirectConversation } from "./conversation.controller.js";

export async function getUsersForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

    const filteredUsers = await User.find({ _id: { $ne: loggedInUserId } }).select("-clerkId");

    res.status(200).json(filteredUsers);
  } catch (error) {
    console.error("Error in getUsersForSidebar:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationsForSidebar(req, res) {
  try {
    const loggedInUserId = req.user._id;

    const myMemberships = await ConversationMember.find({
      userId: loggedInUserId,
      isActive: true,
    })
      .select("conversationId")
      .lean();

    if (myMemberships.length === 0) {
      return res.status(200).json([]);
    }

    const conversationIds = myMemberships.map((m) => m.conversationId);
    const directConversations = await Conversation.find({
      _id: { $in: conversationIds },
      type: "DIRECT",
      isActive: true,
    })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean();

    const peerMembers = await ConversationMember.find({
      conversationId: { $in: directConversations.map((c) => c._id) },
      userId: { $ne: loggedInUserId },
      isActive: true,
    })
      .populate("userId", "-clerkId")
      .lean();

    const peerByConvId = new Map(
      peerMembers.map((m) => [String(m.conversationId), m.userId]),
    );

    const peers = directConversations
      .map((conv) => peerByConvId.get(String(conv._id)))
      .filter(Boolean);

    res.status(200).json(peers);
  } catch (error) {
    console.error("Error in getConversationsForSidebar:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMessages(req, res) {
  try {
    const { id: userToChatId } = req.params;
    const myId = req.user._id;

    const { conversation } = await findOrCreateDirectConversation(myId, userToChatId);

    const messages = await Message.find({
      conversationId: conversation._id,
      deletedAt: null,
    }).sort({ createdAt: 1 });

    res.status(200).json(messages);
  } catch (error) {
    console.error("Error in getMessages:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendMessage(req, res) {
  try {
    const { text } = req.body;
    const { id: receiverId } = req.params;
    const senderId = req.user._id;

    const { conversation } = await findOrCreateDirectConversation(senderId, receiverId);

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

    const newMessage = await Message.create({
      conversationId: conversation._id,
      senderId,
      text,
      image: imageUrl,
      video: videoUrl,
      messageType,
    });

    await Conversation.updateOne(
      { _id: conversation._id },
      { $set: { lastMessage: newMessage._id, lastMessageAt: newMessage.createdAt } },
    );

    // Deliver the message to all active tabs/devices in the receiver's user room
    io.to(getUserRoom(receiverId)).emit("newMessage", newMessage);

    res.status(201).json(newMessage);
  } catch (error) {
    console.error("Error in sendMessage:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}
