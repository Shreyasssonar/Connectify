import prisma from "../lib/prisma.js";
import { presenceManager } from "../lib/socket.js";
import { isValidId } from "../lib/id.js";

export async function requireGroupMembership(groupId, userId) {
  if (!isValidId(groupId)) {
    return { errorStatus: 400, errorMessage: "Invalid group ID" };
  }

  const group = await prisma.conversation.findFirst({
    where: { id: groupId, type: "GROUP", isActive: true },
  });
  if (!group) {
    return { errorStatus: 404, errorMessage: "Group not found" };
  }

  const membership = await prisma.conversationMember.findFirst({
    where: { conversationId: groupId, userId, isActive: true },
  });
  if (!membership) {
    return { errorStatus: 403, errorMessage: "Access denied: not an active group member" };
  }

  return { group, membership };
}

export async function formatGroupWithMembers(group) {
  const memberRows = await prisma.conversationMember.findMany({
    where: { conversationId: group.id, isActive: true },
    include: {
      user: { select: { id: true, fullName: true, email: true, profilePic: true } },
    },
  });

  const members = memberRows.map((m) => {
    const user = m.user || {};
    const uid = String(user.id || m.userId);
    return {
      _id: user.id || m.userId,
      id: user.id || m.userId,
      fullName: user.fullName || "",
      email: user.email || "",
      profilePic: user.profilePic || "",
      role: m.role,
      joinedAt: m.joinedAt,
      lastReadAt: m.lastReadAt,
      isOnline: presenceManager.isUserOnline(uid),
    };
  });

  const admins = memberRows
    .filter((m) => m.role === "OWNER" || m.role === "ADMIN")
    .map((m) => m.userId);

  return {
    ...group,
    _id: group.id,
    createdBy: group.createdById,
    admins,
    members,
    memberCount: members.length,
  };
}

export async function createGroupTransaction({
  name,
  description,
  avatar,
  creatorId,
  otherMemberIds,
}) {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const group = await tx.conversation.create({
      data: {
        type: "GROUP",
        name,
        description,
        avatar,
        createdById: creatorId,
        isActive: true,
      },
    });

    await tx.conversationMember.createMany({
      data: [
        {
          conversationId: group.id,
          userId: creatorId,
          role: "OWNER",
          joinedAt: now,
          lastReadAt: now,
          isActive: true,
        },
        ...otherMemberIds.map((uid) => ({
          conversationId: group.id,
          userId: uid,
          role: "MEMBER",
          joinedAt: now,
          lastReadAt: now,
          isActive: true,
        })),
      ],
    });

    return group;
  });
}

export async function transferGroupOwnership({ ownerMembershipId, targetMembershipId }) {
  return prisma.$transaction(async (tx) => {
    // Demote first so the partial unique index on active OWNER is never violated.
    await tx.conversationMember.update({
      where: { id: ownerMembershipId },
      data: { role: "ADMIN" },
    });
    await tx.conversationMember.update({
      where: { id: targetMembershipId },
      data: { role: "OWNER" },
    });
  });
}

export async function deactivateGroupTransaction(groupId, actorId) {
  return prisma.$transaction([
    prisma.conversation.update({
      where: { id: groupId },
      data: { isActive: false },
    }),
    prisma.conversationMember.updateMany({
      where: { conversationId: groupId },
      data: { isActive: false },
    }),
    prisma.groupInvitation.updateMany({
      where: { conversationId: groupId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date(), revokedById: actorId },
    }),
  ]);
}
