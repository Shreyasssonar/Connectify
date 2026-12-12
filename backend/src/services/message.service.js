import prisma from "../lib/prisma.js";
import { formatMessage } from "./conversation.service.js";
import { MAX_PINNED_MESSAGES } from "../lib/constants.js";

const MESSAGE_INCLUDE = {
  replyTo: {
    select: {
      id: true,
      text: true,
      image: true,
      video: true,
      audio: true,
      fileUrl: true,
      fileName: true,
      messageType: true,
      senderId: true,
      deletedAt: true,
    },
  },
  reactions: true,
  receipts: true,
};

export async function getPaginatedMessages(conversationId, userId, { page = 1, limit = 30 }) {
  const skip = (page - 1) * limit;
  const where = {
    conversationId,
    NOT: { deletedForUserIds: { has: userId } },
    deletions: { none: { userId } },
  };

  const [total, rawMessages] = await Promise.all([
    prisma.message.count({ where }),
    prisma.message.findMany({
      where,
      include: MESSAGE_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  const messages = rawMessages.reverse().map(formatMessage);
  return {
    messages,
    pagination: {
      page,
      limit,
      total,
      hasMore: skip + messages.length < total,
    },
  };
}

export async function createMessage({
  conversationId,
  senderId,
  text,
  image,
  video,
  audio,
  audioMimeType = null,
  audioSize = null,
  audioDuration = null,
  fileUrl = null,
  fileName = null,
  fileMimeType = null,
  fileSize = null,
  messageType = "TEXT",
  replyToId = null,
  deliveredUserIds = [],
  systemData = null,
  forwardedFrom = null,
}) {
  const now = new Date();
  const status = deliveredUserIds.length > 0 ? "DELIVERED" : "SENT";

  const created = await prisma.$transaction(async (tx) => {
    const msg = await tx.message.create({
      data: {
        conversationId,
        senderId,
        text: text || null,
        image: image || null,
        video: video || null,
        audio: audio || null,
        audioMimeType: audio ? audioMimeType || null : null,
        audioSize: audio && typeof audioSize === "number" ? audioSize : null,
        audioDuration: audio && typeof audioDuration === "number" ? audioDuration : null,
        fileUrl: fileUrl || null,
        fileName: fileUrl ? fileName || null : null,
        fileMimeType: fileUrl ? fileMimeType || null : null,
        fileSize: fileUrl && typeof fileSize === "number" ? fileSize : null,
        messageType,
        systemData: systemData || undefined,
        status,
        replyToId: replyToId || null,
        ...(forwardedFrom
          ? {
              forwardedFromMessageId: forwardedFrom.messageId,
              forwardedFromConversationId: forwardedFrom.conversationId,
              forwardedFromSenderId: forwardedFrom.senderId,
              forwardedFromSenderName: forwardedFrom.senderName,
            }
          : {}),
        ...(deliveredUserIds.length > 0
          ? {
              receipts: {
                createMany: {
                  data: deliveredUserIds.map((uid) => ({ userId: uid, deliveredAt: now })),
                  skipDuplicates: true,
                },
              },
            }
          : {}),
        ...(image || video || audio || fileUrl
          ? {
              attachments: {
                create: {
                  url: image || video || audio || fileUrl,
                  mimeType: fileUrl
                    ? fileMimeType || "application/octet-stream"
                    : audio
                      ? audioMimeType || "audio/webm"
                      : video
                        ? "video/*"
                        : "image/*",
                  fileName: fileName || "",
                  fileSize:
                    typeof fileSize === "number"
                      ? fileSize
                      : typeof audioSize === "number"
                        ? audioSize
                        : 0,
                },
              },
            }
          : {}),
      },
      include: MESSAGE_INCLUDE,
    });

    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageId: msg.id, lastMessageAt: msg.createdAt },
    });

    await tx.conversationMember.updateMany({
      where: { conversationId, userId: senderId, isActive: true },
      data: { lastReadAt: msg.createdAt },
    });

    return msg;
  });

  return formatMessage(created);
}

export async function markMessagesRead(conversationId, userId) {
  const now = new Date();
  const unreadMessages = await prisma.message.findMany({
    where: {
      conversationId,
      senderId: { not: userId },
      deletedAt: null,
      NOT: { deletedForUserIds: { has: userId } },
      deletions: { none: { userId } },
      receipts: {
        none: { userId, readAt: { not: null } },
      },
    },
    select: { id: true },
  });

  if (unreadMessages.length === 0) {
    await prisma.conversationMember.updateMany({
      where: { conversationId, userId, isActive: true },
      data: { lastReadAt: now },
    });
    return [];
  }

  const messageIds = unreadMessages.map((m) => m.id);

  await prisma.$transaction([
    prisma.message.updateMany({
      where: { id: { in: messageIds } },
      data: { status: "READ" },
    }),
    ...messageIds.map((messageId) =>
      prisma.messageReceipt.upsert({
        where: { messageId_userId: { messageId, userId } },
        update: { readAt: now, deliveredAt: now },
        create: { messageId, userId, deliveredAt: now, readAt: now },
      }),
    ),
    prisma.conversationMember.updateMany({
      where: { conversationId, userId, isActive: true },
      data: { lastReadAt: now },
    }),
  ]);

  return messageIds.map((messageId) => ({
    messageId: String(messageId),
    status: "READ",
    readByEntry: { userId: String(userId), readAt: now.toISOString() },
  }));
}

export async function toggleMessageReaction(messageId, userId, emoji) {
  const existing = await prisma.messageReaction.findFirst({
    where: { messageId, userId },
  });

  if (existing) {
    if (existing.emoji === emoji) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await prisma.messageReaction.update({
        where: { id: existing.id },
        data: { emoji, reactedAt: new Date() },
      });
    }
  } else {
    await prisma.messageReaction.create({
      data: { messageId, userId, emoji },
    });
  }

  const reactions = await prisma.messageReaction.findMany({
    where: { messageId },
    orderBy: { reactedAt: "asc" },
  });

  return reactions.map((r) => ({
    userId: r.userId,
    emoji: r.emoji,
    reactedAt: r.reactedAt,
  }));
}

export async function removeUserReaction(messageId, userId) {
  await prisma.messageReaction.deleteMany({
    where: { messageId, userId },
  });

  const reactions = await prisma.messageReaction.findMany({
    where: { messageId },
    orderBy: { reactedAt: "asc" },
  });

  return reactions.map((r) => ({
    userId: r.userId,
    emoji: r.emoji,
    reactedAt: r.reactedAt,
  }));
}

export async function getPinnedMessagesForConversation(conversationId) {
  const pins = await prisma.pinnedMessage.findMany({
    where: { conversationId },
    include: {
      message: {
        select: {
          id: true,
          text: true,
          image: true,
          video: true,
          messageType: true,
          senderId: true,
          createdAt: true,
          deletedAt: true,
        },
      },
    },
    orderBy: { pinnedAt: "asc" },
  });

  return pins
    .filter((p) => p.message)
    .map((p) => ({
      _id: p.id,
      messageId: {
        _id: p.message.id,
        id: p.message.id,
        text: p.message.text,
        image: p.message.image,
        video: p.message.video,
        messageType: p.message.messageType,
        senderId: p.message.senderId,
        createdAt: p.message.createdAt,
        deletedAt: p.message.deletedAt,
      },
      pinnedBy: p.pinnedById,
      pinnedAt: p.pinnedAt,
    }));
}

export async function pinMessageInConversation(conversationId, messageId, userId) {
  const existing = await prisma.pinnedMessage.findUnique({
    where: { conversationId_messageId: { conversationId, messageId } },
  });
  if (existing) {
    return { errorStatus: 409, errorMessage: "Message is already pinned" };
  }

  const count = await prisma.pinnedMessage.count({ where: { conversationId } });
  if (count >= MAX_PINNED_MESSAGES) {
    return {
      errorStatus: 400,
      errorMessage: `Maximum of ${MAX_PINNED_MESSAGES} pinned messages per conversation reached`,
    };
  }

  await prisma.pinnedMessage.create({
    data: { conversationId, messageId, pinnedById: userId },
  });

  return { pinnedMessages: await getPinnedMessagesForConversation(conversationId) };
}

export async function unpinMessageInConversation(conversationId, messageId) {
  await prisma.pinnedMessage.deleteMany({
    where: { conversationId, messageId },
  });
  return getPinnedMessagesForConversation(conversationId);
}

export async function searchConversationMessages({
  allowedConversationIds,
  userId,
  queryText,
  page = 1,
  limit = 20,
}) {
  const skip = (page - 1) * limit;
  const where = {
    conversationId: { in: allowedConversationIds },
    deletedAt: null,
    NOT: { deletedForUserIds: { has: userId } },
    deletions: { none: { userId } },
    text: { contains: queryText, mode: "insensitive" },
  };

  const [total, raw] = await Promise.all([
    prisma.message.count({ where }),
    prisma.message.findMany({
      where,
      include: {
        sender: { select: { id: true, fullName: true, email: true, profilePic: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    results: raw.map(formatMessage),
    pagination: {
      page,
      limit,
      total,
      hasMore: skip + raw.length < total,
    },
  };
}
