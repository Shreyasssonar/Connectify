import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { buildDirectConversationKey } from "../lib/constants.js";
import { isValidId } from "../lib/id.js";

export function formatMessage(msg) {
  if (!msg) return null;
  const reactions = Array.isArray(msg.reactions)
    ? msg.reactions.map((r) => ({
        userId: r.userId,
        emoji: r.emoji,
        reactedAt: r.reactedAt,
      }))
    : [];
  const receipts = Array.isArray(msg.receipts) ? msg.receipts : [];
  const deliveredTo = receipts
    .filter((r) => r.deliveredAt)
    .map((r) => ({ userId: r.userId, deliveredAt: r.deliveredAt }));
  const readBy = receipts
    .filter((r) => r.readAt)
    .map((r) => ({ userId: r.userId, readAt: r.readAt }));

  const replyTo = msg.replyTo
    ? {
        _id: msg.replyTo.id,
        id: msg.replyTo.id,
        text: msg.replyTo.text,
        image: msg.replyTo.image,
        video: msg.replyTo.video,
        audio: msg.replyTo.audio || null,
        fileUrl: msg.replyTo.fileUrl || null,
        fileName: msg.replyTo.fileName || null,
        messageType: msg.replyTo.messageType,
        senderId: msg.replyTo.senderId,
        deletedAt: msg.replyTo.deletedAt,
      }
    : null;

  const forwardedFrom = msg.forwardedFromMessageId
    ? {
        messageId: msg.forwardedFromMessageId,
        conversationId: msg.forwardedFromConversationId,
        senderId: msg.forwardedFromSenderId,
        senderName: msg.forwardedFromSenderName || "Unknown",
      }
    : undefined;

  return {
    _id: msg.id,
    id: msg.id,
    conversationId: msg.conversationId,
    senderId: msg.sender
      ? {
          _id: msg.sender.id,
          id: msg.sender.id,
          fullName: msg.sender.fullName,
          email: msg.sender.email,
          profilePic: msg.sender.profilePic || "",
        }
      : msg.senderId,
    text: msg.text,
    image: msg.image,
    video: msg.video,
    audio: msg.audio || null,
    audioMimeType: msg.audioMimeType || null,
    audioSize: msg.audioSize ?? null,
    audioDuration: msg.audioDuration ?? null,
    fileUrl: msg.fileUrl || null,
    fileName: msg.fileName || null,
    fileMimeType: msg.fileMimeType || null,
    fileSize: msg.fileSize ?? null,
    messageType: msg.messageType,
    systemData: msg.systemData,
    status: msg.status,
    deliveredTo,
    readBy,
    reactions,
    replyTo,
    ...(forwardedFrom ? { forwardedFrom } : {}),
    editedAt: msg.editedAt,
    deletedAt: msg.deletedAt,
    deletedBy: msg.deletedById,
    deletedFor: msg.deletedForUserIds || [],
    createdAt: msg.createdAt,
    updatedAt: msg.updatedAt,
  };
}

export function formatConversation(conv, memberRows = [], unreadCount = 0) {
  if (!conv) return null;
  const members = memberRows.map((m) => {
    const user = m.user || {};
    return {
      _id: user.id || m.userId,
      id: user.id || m.userId,
      fullName: user.fullName || "",
      username: user.username || "",
      email: user.email || "",
      profilePic: user.profilePic || "",
      role: m.role,
      joinedAt: m.joinedAt,
      lastReadAt: m.lastReadAt,
    };
  });

  const admins = memberRows
    .filter((m) => m.role === "OWNER" || m.role === "ADMIN")
    .map((m) => m.userId);

  return {
    _id: conv.id,
    id: conv.id,
    type: conv.type,
    directKey: conv.directKey,
    name: conv.name,
    description: conv.description,
    avatar: conv.avatar,
    createdBy: conv.createdById,
    admins,
    lastMessage: conv.lastMessage ? formatMessage(conv.lastMessage) : null,
    lastMessageAt: conv.lastMessageAt,
    settings: conv.settings || {},
    maxMembers: conv.maxMembers,
    isActive: conv.isActive,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    members,
    unreadCount,
  };
}

export async function requireActiveMembership(conversationId, userId) {
  if (!isValidId(conversationId)) {
    return { errorStatus: 400, errorMessage: "Invalid conversation ID" };
  }

  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, isActive: true },
  });
  if (!conversation) {
    return { errorStatus: 404, errorMessage: "Conversation not found" };
  }

  const membership = await prisma.conversationMember.findFirst({
    where: { conversationId, userId, isActive: true },
  });
  if (!membership) {
    return { errorStatus: 403, errorMessage: "Access denied: not a conversation member" };
  }

  return { conversation, membership };
}

export async function getActiveMemberIds(conversationId) {
  const rows = await prisma.conversationMember.findMany({
    where: { conversationId, isActive: true },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

export async function findOrCreateDirectConversation(myId, targetUserId) {
  const directKey = buildDirectConversationKey(myId, targetUserId);

  let conversation = await prisma.conversation.findFirst({
    where: { directKey, type: "DIRECT", isActive: true },
    include: { lastMessage: true },
  });

  let created = false;

  if (!conversation) {
    try {
      conversation = await prisma.$transaction(async (tx) => {
        const conv = await tx.conversation.create({
          data: {
            type: "DIRECT",
            directKey,
            createdById: myId,
            isActive: true,
          },
          include: { lastMessage: true },
        });

        await tx.conversationMember.createMany({
          data: [
            { conversationId: conv.id, userId: myId, role: "MEMBER", isActive: true },
            { conversationId: conv.id, userId: targetUserId, role: "MEMBER", isActive: true },
          ],
          skipDuplicates: true,
        });

        return conv;
      });
      created = true;
    } catch (error) {
      if (error?.code === "P2002") {
        conversation = await prisma.conversation.findFirst({
          where: { directKey, type: "DIRECT", isActive: true },
          include: { lastMessage: true },
        });
      } else {
        throw error;
      }
    }
  }

  // Ensure both members are active and unarchived when starting/re-opening a direct chat
  await Promise.all([
    prisma.conversationMember.upsert({
      where: {
        conversationId_userId: { conversationId: conversation.id, userId: myId },
      },
      update: { isActive: true, isArchived: false },
      create: { conversationId: conversation.id, userId: myId, role: "MEMBER", isActive: true },
    }),
    prisma.conversationMember.upsert({
      where: {
        conversationId_userId: { conversationId: conversation.id, userId: targetUserId },
      },
      update: { isActive: true },
      create: {
        conversationId: conversation.id,
        userId: targetUserId,
        role: "MEMBER",
        isActive: true,
      },
    }),
  ]);

  const members = await prisma.conversationMember.findMany({
    where: { conversationId: conversation.id, isActive: true },
    include: {
      user: { select: { id: true, fullName: true, email: true, profilePic: true } },
    },
  });

  return { conversation, members, created };
}

export async function getUserConversations(userId, { page = 1, limit = 50 } = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const skip = (safePage - 1) * safeLimit;

  const myMemberships = await prisma.conversationMember.findMany({
    where: { userId, isActive: true, isArchived: false },
    select: { conversationId: true, lastReadAt: true },
  });

  if (myMemberships.length === 0) return [];

  const conversationIds = myMemberships.map((m) => m.conversationId);

  const conversations = await prisma.conversation.findMany({
    where: { id: { in: conversationIds }, isActive: true },
    include: { lastMessage: true },
    orderBy: [{ lastMessageAt: "desc" }, { updatedAt: "desc" }],
    skip,
    take: safeLimit,
  });

  if (conversations.length === 0) return [];

  const pageConvIds = conversations.map((c) => c.id);

  const [allMembers, unreadRows] = await Promise.all([
    prisma.conversationMember.findMany({
      where: { conversationId: { in: pageConvIds }, isActive: true },
      include: {
        user: { select: { id: true, fullName: true, username: true, email: true, profilePic: true } },
      },
    }),
    prisma.$queryRaw`
      SELECT m.conversation_id AS "conversationId", COUNT(*)::int AS "unreadCount"
      FROM messages m
      INNER JOIN conversation_members cm
        ON cm.conversation_id = m.conversation_id
        AND cm.user_id = ${userId}::uuid
        AND cm.is_active = true
      WHERE m.conversation_id IN (${Prisma.join(pageConvIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND m.sender_id <> ${userId}::uuid
        AND m.deleted_at IS NULL
        AND NOT (${userId} = ANY(m.deleted_for_user_ids))
        AND NOT EXISTS (
          SELECT 1 FROM message_deletions md
          WHERE md.message_id = m.id AND md.user_id = ${userId}::uuid
        )
        AND m.created_at > COALESCE(cm.last_read_at, '1970-01-01T00:00:00Z'::timestamptz)
      GROUP BY m.conversation_id
    `,
  ]);

  const membersByConvId = new Map();
  for (const member of allMembers) {
    if (!membersByConvId.has(member.conversationId)) {
      membersByConvId.set(member.conversationId, []);
    }
    membersByConvId.get(member.conversationId).push(member);
  }

  const unreadByConvId = new Map(
    (unreadRows || []).map((r) => [String(r.conversationId), Number(r.unreadCount) || 0]),
  );

  return conversations.map((conv) =>
    formatConversation(
      conv,
      membersByConvId.get(conv.id) || [],
      unreadByConvId.get(String(conv.id)) || 0,
    ),
  );
}

export async function getConversationDetails(conversationId, userId, membership) {
  const [conversation, members, unreadCount] = await Promise.all([
    prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { lastMessage: true },
    }),
    prisma.conversationMember.findMany({
      where: { conversationId, isActive: true },
      include: {
        user: { select: { id: true, fullName: true, email: true, profilePic: true } },
      },
    }),
    prisma.message.count({
      where: {
        conversationId,
        senderId: { not: userId },
        deletedAt: null,
        NOT: { deletedForUserIds: { has: userId } },
        createdAt: { gt: membership.lastReadAt || new Date(0) },
      },
    }),
  ]);

  return formatConversation(conversation, members, unreadCount);
}
