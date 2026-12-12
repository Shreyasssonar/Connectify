import prisma from "../lib/prisma.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io } from "../lib/socket.js";
import { formatUser } from "../lib/id.js";
import { findOrCreateDirectConversation, formatMessage } from "../services/conversation.service.js";
import { createMessage } from "../services/message.service.js";

export async function getUsersForSidebar(req, res) {
  try {
    const loggedInUserId = String(req.user._id);
    const users = await prisma.user.findMany({
      where: { id: { not: loggedInUserId }, isActive: true },
      orderBy: { fullName: "asc" },
    });
    res.status(200).json(users.map((u) => formatUser(u)));
  } catch (error) {
    console.error("Error in getUsersForSidebar:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getConversationsForSidebar(req, res) {
  try {
    const loggedInUserId = String(req.user._id);

    const memberships = await prisma.conversationMember.findMany({
      where: {
        userId: loggedInUserId,
        isActive: true,
        conversation: { type: "DIRECT", isActive: true },
      },
      include: {
        conversation: {
          include: {
            members: {
              where: { userId: { not: loggedInUserId }, isActive: true },
              include: { user: true },
            },
          },
        },
      },
    });

    memberships.sort((a, b) => {
      const aTime = a.conversation.lastMessageAt || a.conversation.updatedAt;
      const bTime = b.conversation.lastMessageAt || b.conversation.updatedAt;
      return new Date(bTime) - new Date(aTime);
    });

    const peers = memberships
      .map((m) => m.conversation.members[0]?.user)
      .filter(Boolean)
      .map((u) => formatUser(u));

    res.status(200).json(peers);
  } catch (error) {
    console.error("Error in getConversationsForSidebar:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function getMessages(req, res) {
  try {
    const { id: userToChatId } = req.params;
    const myId = String(req.user._id);

    const { conversation } = await findOrCreateDirectConversation(myId, userToChatId);

    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });

    res.status(200).json(messages.map(formatMessage));
  } catch (error) {
    console.error("Error in getMessages:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}

export async function sendMessage(req, res) {
  try {
    const { text } = req.body;
    const { id: receiverId } = req.params;
    const senderId = String(req.user._id);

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

    const newMessage = await createMessage({
      conversationId: conversation.id,
      senderId,
      text,
      image: imageUrl,
      video: videoUrl,
      messageType,
    });

    io.to(getUserRoom(receiverId)).emit("newMessage", newMessage);
    res.status(201).json(newMessage);
  } catch (error) {
    console.error("Error in sendMessage:", error.message);
    res.status(500).json({ message: "Internal server error" });
  }
}
