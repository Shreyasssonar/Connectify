import { getAuth } from "@clerk/express";
import Conversation, { DEFAULT_MAX_GROUP_MEMBERS } from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import GroupInvitation from "../models/groupInvitation.model.js";
import GroupJoinRequest from "../models/groupJoinRequest.model.js";
import User from "../models/user.model.js";
import { getUserRoom, io } from "../lib/socket.js";
import { SlidingWindowRateLimiter } from "../lib/socketAuth.js";
import {
  canCreateInvitations,
  canManageJoinRequests,
  createSystemMessage,
  generateInvitationToken,
  hashInvitationToken,
} from "../lib/groupPermissions.js";
import { isValidObjectId } from "./conversation.controller.js";
import { emitToGroupMembers, formatGroupWithMembers } from "./group.controller.js";

const invitationLimiter = new SlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 });
const joinRequestLimiter = new SlidingWindowRateLimiter({ maxRequests: 15, windowMs: 60_000 });

async function findValidInvitationByRawToken(rawToken) {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token || token.length < 16) {
    return { errorStatus: 400, errorMessage: "Invalid invitation token" };
  }

  const tokenHash = hashInvitationToken(token);
  const invitation = await GroupInvitation.findOne({ tokenHash });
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

  const group = await Conversation.findOne({
    _id: invitation.conversationId,
    type: "GROUP",
    isActive: true,
  });
  if (!group) {
    return { errorStatus: 404, errorMessage: "Group no longer exists" };
  }

  return { invitation, group };
}

async function emitToGroupAdmins(groupId, event, payload) {
  const admins = await ConversationMember.find({
    conversationId: groupId,
    role: { $in: ["OWNER", "ADMIN"] },
    isActive: true,
  })
    .select("userId")
    .lean();

  const rooms = admins.map((a) => getUserRoom(a.userId));
  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

export async function createGroupInvitation(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;

    if (!invitationLimiter.isAllowed(String(actor._id))) {
      return res.status(429).json({ message: "Too many invitation requests; try again shortly" });
    }

    if (!isValidObjectId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const [group, membership] = await Promise.all([
      Conversation.findOne({ _id: groupId, type: "GROUP", isActive: true }),
      ConversationMember.findOne({ conversationId: groupId, userId: actor._id, isActive: true }),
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

    const invitation = await GroupInvitation.create({
      conversationId: groupId,
      tokenHash,
      createdBy: actor._id,
      expiresAt,
      maxUses,
    });

    const responsePayload = {
      _id: invitation._id,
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
        _id: invitation._id,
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
    const actor = req.user;

    if (!isValidObjectId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const membership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: actor._id,
      isActive: true,
    });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) {
      return res.status(403).json({ message: "Only owners and admins can view invitations" });
    }

    const invitations = await GroupInvitation.find({
      conversationId: groupId,
      isRevoked: false,
      expiresAt: { $gt: new Date() },
    })
      .select("-tokenHash")
      .populate("createdBy", "fullName profilePic")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ invitations });
  } catch (error) {
    console.error("Error in getGroupInvitations:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function revokeGroupInvitation(req, res) {
  try {
    const { groupId, invitationId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(groupId) || !isValidObjectId(invitationId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const membership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: actor._id,
      isActive: true,
    });
    if (!membership || (membership.role !== "OWNER" && membership.role !== "ADMIN")) {
      return res.status(403).json({ message: "Only owners and admins can revoke invitations" });
    }

    const invitation = await GroupInvitation.findOne({
      _id: invitationId,
      conversationId: groupId,
    });
    if (!invitation) {
      return res.status(404).json({ message: "Invitation not found" });
    }

    invitation.isRevoked = true;
    invitation.revokedAt = new Date();
    invitation.revokedBy = actor._id;
    await invitation.save();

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

    const memberCount = await ConversationMember.countDocuments({
      conversationId: group._id,
      isActive: true,
    });

    let alreadyMember = false;
    let pendingRequest = false;

    const auth = getAuth(req);
    if (auth?.userId) {
      const user = await User.findOne({ clerkId: auth.userId }).select("_id").lean();
      if (user) {
        const [member, request] = await Promise.all([
          ConversationMember.findOne({
            conversationId: group._id,
            userId: user._id,
            isActive: true,
          }).lean(),
          GroupJoinRequest.findOne({
            conversationId: group._id,
            userId: user._id,
            status: "PENDING",
          }).lean(),
        ]);
        alreadyMember = Boolean(member);
        pendingRequest = Boolean(request);
      }
    }

    return res.status(200).json({
      valid: true,
      group: {
        _id: group._id,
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

    const { invitation, group, errorStatus, errorMessage } =
      await findValidInvitationByRawToken(token);
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const existingMember = await ConversationMember.findOne({
      conversationId: group._id,
      userId: actor._id,
      isActive: true,
    }).lean();

    if (existingMember) {
      const formatted = await formatGroupWithMembers(group);
      return res.status(200).json({ joined: true, alreadyMember: true, group: formatted });
    }

    // If group requires admin approval, create a pending join request instead of immediate membership.
    if (group.settings?.requireApproval) {
      const existingPending = await GroupJoinRequest.findOne({
        conversationId: group._id,
        userId: actor._id,
        status: "PENDING",
      }).lean();

      if (existingPending) {
        return res.status(200).json({
          joined: false,
          pendingApproval: true,
          request: existingPending,
        });
      }

      const joinRequest = await GroupJoinRequest.create({
        conversationId: group._id,
        userId: actor._id,
        invitationId: invitation._id,
        status: "PENDING",
      });

      await emitToGroupAdmins(group._id, "group:join-request-created", {
        groupId: String(group._id),
        request: {
          ...joinRequest.toObject(),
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
        request: joinRequest,
      });
    }

    const activeCount = await ConversationMember.countDocuments({
      conversationId: group._id,
      isActive: true,
    });
    const maxMembers = group.maxMembers || DEFAULT_MAX_GROUP_MEMBERS;
    if (activeCount >= maxMembers) {
      return res.status(400).json({ message: "Group has reached its maximum member limit" });
    }

    const now = new Date();
    await Promise.all([
      ConversationMember.updateOne(
        { conversationId: group._id, userId: actor._id },
        { $set: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true } },
        { upsert: true },
      ),
      GroupInvitation.updateOne({ _id: invitation._id }, { $inc: { useCount: 1 } }),
    ]);

    await createSystemMessage({
      conversationId: group._id,
      actor,
      event: "MEMBER_JOINED",
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(group._id, "group:member-added", {
      groupId: String(group._id),
      addedUserIds: [String(actor._id)],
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
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";

    if (!joinRequestLimiter.isAllowed(String(actor._id))) {
      return res.status(429).json({ message: "Too many join requests; try again shortly" });
    }

    if (!isValidObjectId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const group = await Conversation.findOne({ _id: groupId, type: "GROUP", isActive: true });
    if (!group) {
      return res.status(404).json({ message: "Group not found" });
    }

    if (group.settings?.visibility === "PRIVATE" && !group.settings?.requireApproval) {
      return res.status(403).json({ message: "This group is private and does not accept requests" });
    }

    const existingMember = await ConversationMember.findOne({
      conversationId: groupId,
      userId: actor._id,
      isActive: true,
    }).lean();
    if (existingMember) {
      return res.status(409).json({ message: "You are already a member of this group" });
    }

    const existingPending = await GroupJoinRequest.findOne({
      conversationId: groupId,
      userId: actor._id,
      status: "PENDING",
    }).lean();
    if (existingPending) {
      return res.status(409).json({ message: "You already have a pending join request" });
    }

    const joinRequest = await GroupJoinRequest.create({
      conversationId: groupId,
      userId: actor._id,
      message: message.slice(0, 300),
      status: "PENDING",
    });

    await emitToGroupAdmins(groupId, "group:join-request-created", {
      groupId: String(groupId),
      request: {
        ...joinRequest.toObject(),
        userId: {
          _id: actor._id,
          fullName: actor.fullName,
          email: actor.email,
          profilePic: actor.profilePic,
        },
      },
    });

    return res.status(201).json({ request: joinRequest });
  } catch (error) {
    console.error("Error in createJoinRequest:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getJoinRequests(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(groupId)) {
      return res.status(400).json({ message: "Invalid group ID" });
    }

    const membership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: actor._id,
      isActive: true,
    });
    if (!canManageJoinRequests(membership)) {
      return res.status(403).json({ message: "Only owners and admins can view join requests" });
    }

    // Mark expired pending requests
    await GroupJoinRequest.updateMany(
      {
        conversationId: groupId,
        status: "PENDING",
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: "EXPIRED" } },
    );

    const requests = await GroupJoinRequest.find({
      conversationId: groupId,
      status: "PENDING",
    })
      .populate("userId", "fullName email profilePic")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ requests });
  } catch (error) {
    console.error("Error in getJoinRequests:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function reviewJoinRequest(req, res) {
  try {
    const { groupId, requestId } = req.params;
    const actor = req.user;
    const action = req.body?.action;

    if (!["APPROVE", "REJECT"].includes(action)) {
      return res.status(400).json({ message: "Action must be APPROVE or REJECT" });
    }
    if (!isValidObjectId(groupId) || !isValidObjectId(requestId)) {
      return res.status(400).json({ message: "Invalid ID" });
    }

    const [group, membership] = await Promise.all([
      Conversation.findOne({ _id: groupId, type: "GROUP", isActive: true }),
      ConversationMember.findOne({ conversationId: groupId, userId: actor._id, isActive: true }),
    ]);

    if (!group) return res.status(404).json({ message: "Group not found" });
    if (!canManageJoinRequests(membership)) {
      return res.status(403).json({ message: "Only owners and admins can review join requests" });
    }

    const joinRequest = await GroupJoinRequest.findOne({
      _id: requestId,
      conversationId: groupId,
    });
    if (!joinRequest) {
      return res.status(404).json({ message: "Join request not found" });
    }
    if (joinRequest.status !== "PENDING") {
      return res.status(400).json({ message: `Join request is already ${joinRequest.status}` });
    }
    if (joinRequest.expiresAt && new Date(joinRequest.expiresAt) <= new Date()) {
      joinRequest.status = "EXPIRED";
      await joinRequest.save();
      return res.status(410).json({ message: "Join request has expired" });
    }

    joinRequest.status = action === "APPROVE" ? "APPROVED" : "REJECTED";
    joinRequest.reviewedBy = actor._id;
    joinRequest.reviewedAt = new Date();
    await joinRequest.save();

    if (action === "APPROVE") {
      const activeCount = await ConversationMember.countDocuments({
        conversationId: groupId,
        isActive: true,
      });
      const maxMembers = group.maxMembers || DEFAULT_MAX_GROUP_MEMBERS;
      if (activeCount >= maxMembers) {
        return res.status(400).json({ message: "Group has reached its maximum member limit" });
      }

      const now = new Date();
      await ConversationMember.updateOne(
        { conversationId: groupId, userId: joinRequest.userId },
        { $set: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true } },
        { upsert: true },
      );

      if (joinRequest.invitationId) {
        await GroupInvitation.updateOne(
          { _id: joinRequest.invitationId },
          { $inc: { useCount: 1 } },
        );
      }

      const joinedUser = await User.findById(joinRequest.userId).select("fullName").lean();
      await createSystemMessage({
        conversationId: groupId,
        actor: joinedUser ? { _id: joinRequest.userId, fullName: joinedUser.fullName } : { _id: joinRequest.userId, fullName: "User" },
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
      status: joinRequest.status,
    });
    io.to(getUserRoom(joinRequest.userId)).emit("group:join-request-updated", {
      groupId: String(groupId),
      requestId: String(requestId),
      status: joinRequest.status,
    });

    return res.status(200).json({ request: joinRequest });
  } catch (error) {
    console.error("Error in reviewJoinRequest:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
