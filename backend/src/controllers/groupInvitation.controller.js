import { getAuth } from "@clerk/express";
import prisma from "../lib/prisma.js";
import { DEFAULT_MAX_GROUP_MEMBERS } from "../lib/constants.js";
import { getUserRoom, io } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import {
  canCreateInvitations,
  canManageJoinRequests,
  createSystemMessage,
  generateInvitationToken,
  hashInvitationToken,
} from "../lib/groupPermissions.js";
import { isValidId } from "../lib/id.js";
import { emitToGroupMembers, formatGroupWithMembers } from "./group.controller.js";

const invitationLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const joinRequestLimiter = new SlidingWindowRateLimiter({ maxRequests: 15, windowMs: 60_000 });

async function findValidInvitationByRawToken(rawToken) {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token || token.length < 16) {
    return { errorStatus: 400, errorMessage: "Invalid invitation token" };
  }

  const tokenHash = hashInvitationToken(token);
  const invitation = await prisma.groupInvitation.findUnique({ where: { tokenHash } });
  if (!invitation) {
    return { errorStatus: 404, errorMessage: "Invitation not found" };
  }

  if (invitation.isRevoked) {
    return { errorStatus: 410, errorMessage: "This invitation has been revoked" };
  }

  if (invitation.expiresAt && new Date(invitation.expiresAt) <= new Date()) {
    return { errorStatus: 410, errorMessage: "This invitation has expired" };
  }

  if (invitation.maxUses !== null && invitation.useCount >= invitation.maxUses) {
    return { errorStatus: 410, errorMessage: "This invitation has reached its maximum usage limit" };
  }

  const group = await prisma.conversation.findFirst({
    where: { id: invitation.conversationId, type: "GROUP", isActive: true },
  });
  if (!group) {
    return { errorStatus: 404, errorMessage: "Group no longer exists" };
  }

  return { invitation, group };
}

async function emitToGroupAdmins(groupId, event, payload) {
  const admins = await prisma.conversationMember.findMany({
    where: {
      conversationId: groupId,
      role: { in: ["OWNER", "ADMIN"] },
      isActive: true,
    },
    select: { userId: true },
  });

  const rooms = admins.map((a) => getUserRoom(a.userId));
  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

export async function createGroupInvitation(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;
    const actorId = String(actor._id);

    if (!invitationLimiter.isAllowed(actorId)) {
      return res.status(429).json({ message: "Too many invitation requests; try again shortly" });
    }

    if (!isValidId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const [group, membership] = await Promise.all([
      prisma.conversation.findFirst({ where: { id: groupId, type: "GROUP", isActive: true } }),
      prisma.conversationMember.findFirst({
        where: { conversationId: groupId, userId: actorId, isActive: true },
      }),
    ]);

    if (!group) return res.status(404).json({ message: "Group not found" });
    if (!membership) return res.status(403).json({ message: "Access denied" });
    if (!canCreateInvitations(group, membership)) {
      return res.status(403).json({ message: "Not authorized to create invitations for this group" });
    }

    const expiresInHours = Math.min(
      720,
      Math.max(1, Number.parseInt(req.body?.expiresInHours, 10) || 168),
    );
    const maxUses =
      req.body?.maxUses !== undefined && req.body?.maxUses !== null && req.body?.maxUses !== ""
        ? Math.max(1, Number.parseInt(req.body.maxUses, 10) || 1)
        : null;

    const { rawToken, tokenHash } = generateInvitationToken();
    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);

    const invitation = await prisma.groupInvitation.create({
      data: {
        conversationId: groupId,
        tokenHash,
        createdById: actorId,
        expiresAt,
        maxUses,
      },
    });

    const responsePayload = {
      _id: invitation.id,
      conversationId: String(groupId),
      token: rawToken,
      expiresAt: invitation.expiresAt,
      maxUses: invitation.maxUses,
      useCount: invitation.useCount,
      isRevoked: invitation.isRevoked,
      createdAt: invitation.createdAt,
    };

    await emitToGroupAdmins(groupId, "group:invitation-created", {
      groupId: String(groupId),
      invitation: {
        _id: invitation.id,
        expiresAt: invitation.expiresAt,
        maxUses: invitation.maxUses,
        useCount: invitation.useCount,
        isRevoked: invitation.isRevoked,
        createdAt: invitation.createdAt,
      },
    });

    return res.status(201).json(responsePayload);
  } catch (error) {
    console.error("Error in createGroupInvitation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGroupInvitations(req, res) {
  try {
    const { groupId } = req.params;
    const actorId = String(req.user._id);

    if (!isValidId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const membership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: actorId, isActive: true },
    });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) {
      return res.status(403).json({ message: "Only owners and admins can view invitations" });
    }

    const invitations = await prisma.groupInvitation.findMany({
      where: {
        conversationId: groupId,
        isRevoked: false,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        conversationId: true,
        createdById: true,
        expiresAt: true,
        maxUses: true,
        useCount: true,
        isRevoked: true,
        createdAt: true,
        createdBy: { select: { id: true, fullName: true, profilePic: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      invitations: invitations.map((inv) => ({
        ...inv,
        _id: inv.id,
        createdBy: inv.createdBy
          ? { _id: inv.createdBy.id, fullName: inv.createdBy.fullName, profilePic: inv.createdBy.profilePic }
          : inv.createdById,
      })),
    });
  } catch (error) {
    console.error("Error in getGroupInvitations:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function revokeGroupInvitation(req, res) {
  try {
    const { groupId, invitationId } = req.params;
    const actorId = String(req.user._id);

    if (!isValidId(groupId) || !isValidId(invitationId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const membership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: actorId, isActive: true },
    });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) {
      return res.status(403).json({ message: "Only owners and admins can revoke invitations" });
    }

    const invitation = await prisma.groupInvitation.findFirst({
      where: { id: invitationId, conversationId: groupId },
    });
    if (!invitation) {
      return res.status(404).json({ message: "Invitation not found" });
    }

    await prisma.groupInvitation.update({
      where: { id: invitation.id },
      data: { isRevoked: true, revokedAt: new Date(), revokedById: actorId },
    });

    return res.status(200).json({ message: "Invitation revoked", invitationId: String(invitationId) });
  } catch (error) {
    console.error("Error in revokeGroupInvitation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getInvitationPreview(req, res) {
  try {
    const { token } = req.params;
    const { group, errorStatus, errorMessage } = await findValidInvitationByRawToken(token);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const memberCount = await prisma.conversationMember.count({
      where: { conversationId: group.id, isActive: true },
    });

    let alreadyMember = false;
    let pendingRequest = false;

    const auth = getAuth(req);
    if (auth?.userId) {
      const user = await prisma.user.findUnique({
        where: { clerkId: auth.userId },
        select: { id: true },
      });
      if (user) {
        const [member, request] = await Promise.all([
          prisma.conversationMember.findFirst({
            where: { conversationId: group.id, userId: user.id, isActive: true },
          }),
          prisma.groupJoinRequest.findFirst({
            where: { conversationId: group.id, userId: user.id, status: "PENDING" },
          }),
        ]);
        alreadyMember = Boolean(member);
        pendingRequest = Boolean(request);
      }
    }

    return res.status(200).json({
      valid: true,
      group: {
        _id: group.id,
        name: group.name,
        description: group.description,
        avatar: group.avatar,
        memberCount,
        requireApproval: Boolean(group.settings?.requireApproval),
      },
      alreadyMember,
      pendingRequest,
    });
  } catch (error) {
    console.error("Error in getInvitationPreview:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function joinGroupViaInvitation(req, res) {
  try {
    const { token } = req.params;
    const actor = req.user;
    const actorId = String(actor._id);

    const { invitation, group, errorStatus, errorMessage } =
      await findValidInvitationByRawToken(token);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const existingMember = await prisma.conversationMember.findFirst({
      where: { conversationId: group.id, userId: actorId, isActive: true },
    });

    if (existingMember) {
      const formatted = await formatGroupWithMembers(group);
      return res.status(200).json({ joined: true, alreadyMember: true, group: formatted });
    }

    if (group.settings?.requireApproval) {
      const existingPending = await prisma.groupJoinRequest.findFirst({
        where: { conversationId: group.id, userId: actorId, status: "PENDING" },
      });

      if (existingPending) {
        return res.status(200).json({
          joined: false,
          pendingApproval: true,
          request: { ...existingPending, _id: existingPending.id },
        });
      }

      const joinRequest = await prisma.groupJoinRequest.create({
        data: {
          conversationId: group.id,
          userId: actorId,
          invitationId: invitation.id,
          status: "PENDING",
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      await emitToGroupAdmins(group.id, "group:join-request-created", {
        groupId: String(group.id),
        request: {
          ...joinRequest,
          _id: joinRequest.id,
          userId: {
            _id: actor._id,
            fullName: actor.fullName,
            email: actor.email,
            profilePic: actor.profilePic,
          },
        },
      });

      return res.status(202).json({
        joined: false,
        pendingApproval: true,
        request: { ...joinRequest, _id: joinRequest.id },
      });
    }

    const activeCount = await prisma.conversationMember.count({
      where: { conversationId: group.id, isActive: true },
    });
    const maxMembers = group.maxMembers || DEFAULT_MAX_GROUP_MEMBERS;
    if (activeCount >= maxMembers) {
      return res.status(400).json({ message: "Group has reached its maximum member limit" });
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.conversationMember.upsert({
        where: {
          conversationId_userId: { conversationId: group.id, userId: actorId },
        },
        update: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true },
        create: {
          conversationId: group.id,
          userId: actorId,
          role: "MEMBER",
          joinedAt: now,
          lastReadAt: now,
          isActive: true,
        },
      }),
      prisma.groupInvitation.update({
        where: { id: invitation.id },
        data: { useCount: { increment: 1 } },
      }),
    ]);

    await createSystemMessage({
      conversationId: group.id,
      actor,
      event: "MEMBER_JOINED",
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(group.id, "group:member-added", {
      groupId: String(group.id),
      addedUserIds: [actorId],
      group: formatted,
    });

    return res.status(200).json({ joined: true, group: formatted });
  } catch (error) {
    console.error("Error in joinGroupViaInvitation:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function createJoinRequest(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;
    const actorId = String(actor._id);
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";

    if (!joinRequestLimiter.isAllowed(actorId)) {
      return res.status(429).json({ message: "Too many join requests; try again shortly" });
    }

    if (!isValidId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const group = await prisma.conversation.findFirst({
      where: { id: groupId, type: "GROUP", isActive: true },
    });
    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    if (group.settings?.visibility === "PRIVATE" && !group.settings?.requireApproval) {
      return res.status(403).json({ message: "This group is private and does not accept requests" });
    }

    const existingMember = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: actorId, isActive: true },
    });
    if (existingMember) {
      return res.status(409).json({ message: "You are already a member of this group" });
    }

    const existingPending = await prisma.groupJoinRequest.findFirst({
      where: { conversationId: groupId, userId: actorId, status: "PENDING" },
    });
    if (existingPending) {
      return res.status(409).json({ message: "You already have a pending join request" });
    }

    const joinRequest = await prisma.groupJoinRequest.create({
      data: {
        conversationId: groupId,
        userId: actorId,
        message: message.slice(0, 300),
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    await emitToGroupAdmins(groupId, "group:join-request-created", {
      groupId: String(groupId),
      request: {
        ...joinRequest,
        _id: joinRequest.id,
        userId: {
          _id: actor._id,
          fullName: actor.fullName,
          email: actor.email,
          profilePic: actor.profilePic,
        },
      },
    });

    return res.status(201).json({ request: { ...joinRequest, _id: joinRequest.id } });
  } catch (error) {
    console.error("Error in createJoinRequest:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getJoinRequests(req, res) {
  try {
    const { groupId } = req.params;
    const actorId = String(req.user._id);

    if (!isValidId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const membership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: actorId, isActive: true },
    });
    if (!canManageJoinRequests(membership)) {
      return res.status(403).json({ message: "Only owners and admins can view join requests" });
    }

    await prisma.groupJoinRequest.updateMany({
      where: {
        conversationId: groupId,
        status: "PENDING",
        expiresAt: { lte: new Date() },
      },
      data: { status: "EXPIRED" },
    });

    const requests = await prisma.groupJoinRequest.findMany({
      where: { conversationId: groupId, status: "PENDING" },
      include: {
        user: { select: { id: true, fullName: true, email: true, profilePic: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({
      requests: requests.map((r) => ({
        ...r,
        _id: r.id,
        userId: r.user
          ? {
              _id: r.user.id,
              fullName: r.user.fullName,
              email: r.user.email,
              profilePic: r.user.profilePic,
            }
          : r.userId,
      })),
    });
  } catch (error) {
    console.error("Error in getJoinRequests:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function reviewJoinRequest(req, res) {
  try {
    const { groupId, requestId } = req.params;
    const actorId = String(req.user._id);
    const action = req.body?.action;

    if (!["APPROVE", "REJECT"].includes(action)) {
      return res.status(400).json({ message: "Action must be APPROVE or REJECT" });
    }
    if (!isValidId(groupId) || !isValidId(requestId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [group, membership] = await Promise.all([
      prisma.conversation.findFirst({ where: { id: groupId, type: "GROUP", isActive: true } }),
      prisma.conversationMember.findFirst({
        where: { conversationId: groupId, userId: actorId, isActive: true },
      }),
    ]);

    if (!group) return res.status(404).json({ message: "Group not found" });
    if (!canManageJoinRequests(membership)) {
      return res.status(403).json({ message: "Only owners and admins can review join requests" });
    }

    const joinRequest = await prisma.groupJoinRequest.findFirst({
      where: { id: requestId, conversationId: groupId },
    });
    if (!joinRequest) {
      return res.status(404).json({ message: "Join request not found" });
    }
    if (joinRequest.status !== "PENDING") {
      return res.status(400).json({ message: `Join request is already ${joinRequest.status}` });
    }
    if (joinRequest.expiresAt && new Date(joinRequest.expiresAt) <= new Date()) {
      await prisma.groupJoinRequest.update({
        where: { id: joinRequest.id },
        data: { status: "EXPIRED" },
      });
      return res.status(410).json({ message: "Join request has expired" });
    }

    const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    const updatedRequest = await prisma.groupJoinRequest.update({
      where: { id: joinRequest.id },
      data: { status: nextStatus, reviewedById: actorId, reviewedAt: new Date() },
    });

    if (action === "APPROVE") {
      const activeCount = await prisma.conversationMember.count({
        where: { conversationId: groupId, isActive: true },
      });
      const maxMembers = group.maxMembers || DEFAULT_MAX_GROUP_MEMBERS;
      if (activeCount >= maxMembers) {
        return res.status(400).json({ message: "Group has reached its maximum member limit" });
      }

      const now = new Date();
      await prisma.$transaction([
        prisma.conversationMember.upsert({
          where: {
            conversationId_userId: { conversationId: groupId, userId: joinRequest.userId },
          },
          update: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true },
          create: {
            conversationId: groupId,
            userId: joinRequest.userId,
            role: "MEMBER",
            joinedAt: now,
            lastReadAt: now,
            isActive: true,
          },
        }),
        ...(joinRequest.invitationId
          ? [
              prisma.groupInvitation.update({
                where: { id: joinRequest.invitationId },
                data: { useCount: { increment: 1 } },
              }),
            ]
          : []),
      ]);

      const joinedUser = await prisma.user.findUnique({
        where: { id: joinRequest.userId },
        select: { fullName: true },
      });
      await createSystemMessage({
        conversationId: groupId,
        actor: joinedUser
          ? { _id: joinRequest.userId, fullName: joinedUser.fullName }
          : { _id: joinRequest.userId, fullName: "User" },
        event: "MEMBER_JOINED",
      });

      const formatted = await formatGroupWithMembers(group);
      await emitToGroupMembers(groupId, "group:member-added", {
        groupId: String(groupId),
        addedUserIds: [String(joinRequest.userId)],
        group: formatted,
      });
    }

    await emitToGroupAdmins(groupId, "group:join-request-updated", {
      groupId: String(groupId),
      requestId: String(requestId),
      status: updatedRequest.status,
    });
    io.to(getUserRoom(joinRequest.userId)).emit("group:join-request-updated", {
      groupId: String(groupId),
      requestId: String(requestId),
      status: updatedRequest.status,
    });

    return res.status(200).json({ request: { ...updatedRequest, _id: updatedRequest.id } });
  } catch (error) {
    console.error("Error in reviewJoinRequest:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
