import mongoose from "mongoose";
import Conversation, {
  DEFAULT_MAX_GROUP_MEMBERS,
  GROUP_VISIBILITIES,
  PERMISSION_POLICIES,
  REMOVE_PERMISSION_POLICIES,
} from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import GroupInvitation from "../models/groupInvitation.model.js";
import User from "../models/user.model.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io, presenceManager } from "../lib/socket.js";
import {
  canAddMembers,
  canEditGroupInfo,
  canRemoveMembers,
  createSystemMessage,
} from "../lib/groupPermissions.js";
import { isValidObjectId } from "./conversation.controller.js";

async function requireGroupMembership(groupId, userId) {
  if (!isValidObjectId(groupId)) {
    return { errorStatus: 400, errorMessage: "Invalid group ID" };
  }

  const group = await Conversation.findOne({ _id: groupId, type: "GROUP", isActive: true });
  if (!group) {
    return { errorStatus: 404, errorMessage: "Group not found" };
  }

  const membership = await ConversationMember.findOne({
    conversationId: groupId,
    userId,
    isActive: true,
  });

  if (!membership) {
    return { errorStatus: 403, errorMessage: "Access denied: not an active group member" };
  }

  return { group, membership };
}

export async function formatGroupWithMembers(groupDoc) {
  const group = groupDoc.toObject ? groupDoc.toObject() : groupDoc;
  const memberDocs = await ConversationMember.find({
    conversationId: group._id,
    isActive: true,
  })
    .populate("userId", "-clerkId")
    .lean();

  const members = memberDocs.map((m) => {
    const user = m.userId || {};
    const uid = String(user._id || m.userId);
    return {
      _id: user._id || m.userId,
      fullName: user.fullName || "",
      email: user.email || "",
      profilePic: user.profilePic || "",
      role: m.role,
      joinedAt: m.joinedAt,
      lastReadAt: m.lastReadAt,
      isOnline: presenceManager.isUserOnline(uid),
    };
  });

  return {
    ...group,
    members,
    memberCount: members.length,
  };
}

export async function emitToGroupMembers(groupId, event, payload, extraUserIds = []) {
  const activeMembers = await ConversationMember.find({
    conversationId: groupId,
    isActive: true,
  })
    .select("userId")
    .lean();

  const uniqueIds = new Set([
    ...activeMembers.map((m) => String(m.userId)),
    ...extraUserIds.map((id) => String(id)),
  ]);

  const rooms = Array.from(uniqueIds).map((id) => getUserRoom(id));
  if (rooms.length > 0) {
    io.to(rooms).emit(event, payload);
  }
}

export async function createGroup(req, res) {
  try {
    const creator = req.user;
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const description =
      typeof req.body?.description === "string" ? req.body.description.trim() : "";

    if (!name || name.length > 100) {
      return res.status(400).json({ message: "Group name must be between 1 and 100 characters" });
    }
    if (description.length > 500) {
      return res.status(400).json({ message: "Group description must be at most 500 characters" });
    }

    let rawMemberIds = req.body?.memberIds;
    if (typeof rawMemberIds === "string") {
      try {
        rawMemberIds = JSON.parse(rawMemberIds);
      } catch {
        rawMemberIds = rawMemberIds.split(",").map((s) => s.trim());
      }
    }

    const candidateIds = Array.isArray(rawMemberIds)
      ? [...new Set(rawMemberIds.map((id) => String(id).trim()).filter(Boolean))]
      : [];

    const otherMemberIds = candidateIds.filter((id) => id !== String(creator._id));
    for (const id of otherMemberIds) {
      if (!isValidObjectId(id)) {
        return res.status(400).json({ message: `Invalid member user ID: ${id}` });
      }
    }

    const totalMembers = 1 + otherMemberIds.length;
    if (totalMembers > DEFAULT_MAX_GROUP_MEMBERS) {
      return res.status(400).json({
        message: `Group cannot exceed ${DEFAULT_MAX_GROUP_MEMBERS} members`,
      });
    }

    if (otherMemberIds.length > 0) {
      const existingUsers = await User.find({ _id: { $in: otherMemberIds } })
        .select("_id")
        .lean();
      if (existingUsers.length !== otherMemberIds.length) {
        return res.status(400).json({ message: "One or more selected users do not exist" });
      }
    }

    let avatarUrl = typeof req.body?.avatar === "string" ? req.body.avatar.trim() : "";
    if (req.file) {
      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }
      avatarUrl = await uploadChatMedia(req.file);
    }

    const group = await Conversation.create({
      type: "GROUP",
      name,
      description,
      avatar: avatarUrl,
      createdBy: creator._id,
      admins: [],
      isActive: true,
    });

    const now = new Date();
    const memberDocs = [
      {
        conversationId: group._id,
        userId: creator._id,
        role: "OWNER",
        joinedAt: now,
        lastReadAt: now,
        isActive: true,
      },
      ...otherMemberIds.map((uid) => ({
        conversationId: group._id,
        userId: uid,
        role: "MEMBER",
        joinedAt: now,
        lastReadAt: now,
        isActive: true,
      })),
    ];

    await ConversationMember.insertMany(memberDocs);

    await createSystemMessage({
      conversationId: group._id,
      actor: creator,
      event: "GROUP_CREATED",
      emitToRooms: false,
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(group._id, "group:created", formatted);

    return res.status(201).json(formatted);
  } catch (error) {
    console.error("Error in createGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGroup(req, res) {
  try {
    const { groupId } = req.params;
    const { group, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      req.user._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const formatted = await formatGroupWithMembers(group);
    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in getGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateGroup(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;
    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const hasInfoChange =
      req.body?.name !== undefined ||
      req.body?.description !== undefined ||
      req.body?.avatar !== undefined ||
      Boolean(req.file);

    const hasSettingsChange = req.body?.settings !== undefined;

    if (!hasInfoChange && !hasSettingsChange) {
      return res.status(400).json({ message: "No valid group updates provided" });
    }

    if (hasInfoChange && !canEditGroupInfo(group, membership)) {
      return res.status(403).json({ message: "Not authorized to edit group information" });
    }

    if (hasSettingsChange && membership.role !== "OWNER" && membership.role !== "ADMIN") {
      return res.status(403).json({ message: "Only owners and admins can update group settings" });
    }

    const eventsToLog = [];

    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name || "").trim();
      if (!nextName || nextName.length > 100) {
        return res.status(400).json({ message: "Group name must be between 1 and 100 characters" });
      }
      if (nextName !== group.name) {
        group.name = nextName;
        eventsToLog.push({ event: "GROUP_NAME_CHANGED", meta: { name: nextName } });
      }
    }

    if (req.body?.description !== undefined) {
      const nextDesc = String(req.body.description || "").trim();
      if (nextDesc.length > 500) {
        return res.status(400).json({ message: "Description must be at most 500 characters" });
      }
      if (nextDesc !== group.description) {
        group.description = nextDesc;
        eventsToLog.push({ event: "GROUP_DESCRIPTION_CHANGED" });
      }
    }

    if (req.file) {
      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }
      group.avatar = await uploadChatMedia(req.file);
      eventsToLog.push({ event: "GROUP_AVATAR_CHANGED" });
    } else if (req.body?.avatar !== undefined) {
      group.avatar = String(req.body.avatar || "").trim();
      eventsToLog.push({ event: "GROUP_AVATAR_CHANGED" });
    }

    if (hasSettingsChange) {
      const incoming = req.body.settings;
      if (typeof incoming !== "object" || incoming === null) {
        return res.status(400).json({ message: "Invalid settings payload" });
      }

      // Only OWNER can change whoCanRemoveMembers or whoCanEditInfo to OWNER_ONLY
      const nextSettings = { ...(group.settings?.toObject ? group.settings.toObject() : group.settings) };

      if (incoming.allowMemberMessages !== undefined) {
        nextSettings.allowMemberMessages = Boolean(incoming.allowMemberMessages);
      }
      if (incoming.allowMemberInvites !== undefined) {
        nextSettings.allowMemberInvites = Boolean(incoming.allowMemberInvites);
      }
      if (incoming.requireApproval !== undefined) {
        nextSettings.requireApproval = Boolean(incoming.requireApproval);
      }
      if (incoming.whoCanEditInfo !== undefined) {
        if (!PERMISSION_POLICIES.includes(incoming.whoCanEditInfo)) {
          return res.status(400).json({ message: "Invalid whoCanEditInfo policy" });
        }
        nextSettings.whoCanEditInfo = incoming.whoCanEditInfo;
      }
      if (incoming.whoCanAddMembers !== undefined) {
        if (!PERMISSION_POLICIES.includes(incoming.whoCanAddMembers)) {
          return res.status(400).json({ message: "Invalid whoCanAddMembers policy" });
        }
        nextSettings.whoCanAddMembers = incoming.whoCanAddMembers;
      }
      if (incoming.whoCanPinMessages !== undefined) {
        if (!PERMISSION_POLICIES.includes(incoming.whoCanPinMessages)) {
          return res.status(400).json({ message: "Invalid whoCanPinMessages policy" });
        }
        nextSettings.whoCanPinMessages = incoming.whoCanPinMessages;
      }
      if (incoming.whoCanRemoveMembers !== undefined) {
        if (!REMOVE_PERMISSION_POLICIES.includes(incoming.whoCanRemoveMembers)) {
          return res.status(400).json({ message: "Invalid whoCanRemoveMembers policy" });
        }
        nextSettings.whoCanRemoveMembers = incoming.whoCanRemoveMembers;
      }
      if (incoming.visibility !== undefined) {
        if (!GROUP_VISIBILITIES.includes(incoming.visibility)) {
          return res.status(400).json({ message: "Invalid visibility policy" });
        }
        nextSettings.visibility = incoming.visibility;
      }

      group.settings = nextSettings;
      eventsToLog.push({ event: "GROUP_SETTINGS_UPDATED" });
    }

    await group.save();

    for (const item of eventsToLog) {
      await createSystemMessage({
        conversationId: group._id,
        actor,
        event: item.event,
        meta: item.meta,
      });
    }

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(group._id, "group:updated", formatted);

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in updateGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteGroup(req, res) {
  try {
    const { groupId } = req.params;
    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      req.user._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role !== "OWNER") {
      return res.status(403).json({ message: "Only the group owner can deactivate the group" });
    }

    const activeMembers = await ConversationMember.find({
      conversationId: groupId,
      isActive: true,
    })
      .select("userId")
      .lean();
    const memberIds = activeMembers.map((m) => String(m.userId));

    await Promise.all([
      Conversation.updateOne({ _id: groupId }, { $set: { isActive: false } }),
      ConversationMember.updateMany({ conversationId: groupId }, { $set: { isActive: false } }),
      GroupInvitation.updateMany(
        { conversationId: groupId, isRevoked: false },
        { $set: { isRevoked: true, revokedAt: new Date(), revokedBy: req.user._id } },
      ),
    ]);

    const rooms = memberIds.map((id) => getUserRoom(id));
    if (rooms.length > 0) {
      io.to(rooms).emit("group:updated", {
        _id: String(group._id),
        isActive: false,
      });
    }

    return res.status(200).json({ message: "Group deactivated", groupId: String(group._id) });
  } catch (error) {
    console.error("Error in deleteGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function getGroupMembers(req, res) {
  try {
    const { groupId } = req.params;
    const query = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

    const { group, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      req.user._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const formatted = await formatGroupWithMembers(group);
    const members = query
      ? formatted.members.filter(
          (m) =>
            m.fullName.toLowerCase().includes(query) || m.email.toLowerCase().includes(query),
        )
      : formatted.members;

    return res.status(200).json({ members });
  } catch (error) {
    console.error("Error in getGroupMembers:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function addGroupMembers(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;
    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (!canAddMembers(group, membership)) {
      return res.status(403).json({ message: "Not authorized to add members to this group" });
    }

    const userIds = Array.isArray(req.body?.userIds)
      ? [...new Set(req.body.userIds.map((id) => String(id).trim()).filter(Boolean))]
      : [];

    if (userIds.length === 0) {
      return res.status(400).json({ message: "Provide at least one userId" });
    }
    for (const id of userIds) {
      if (!isValidObjectId(id)) {
        return res.status(400).json({ message: `Invalid user ID: ${id}` });
      }
    }

    const [usersToAdd, currentActiveMembers] = await Promise.all([
      User.find({ _id: { $in: userIds } }).select("-clerkId").lean(),
      ConversationMember.find({ conversationId: groupId, isActive: true }).lean(),
    ]);

    if (usersToAdd.length !== userIds.length) {
      return res.status(404).json({ message: "One or more users not found" });
    }

    const activeIds = new Set(currentActiveMembers.map((m) => String(m.userId)));
    const newUsers = usersToAdd.filter((u) => !activeIds.has(String(u._id)));

    if (newUsers.length === 0) {
      return res.status(409).json({ message: "All selected users are already group members" });
    }

    const maxMembers = group.maxMembers || DEFAULT_MAX_GROUP_MEMBERS;
    if (currentActiveMembers.length + newUsers.length > maxMembers) {
      return res.status(400).json({
        message: `Adding these users exceeds the group limit of ${maxMembers} members`,
      });
    }

    const now = new Date();
    await Promise.all(
      newUsers.map((u) =>
        ConversationMember.updateOne(
          { conversationId: groupId, userId: u._id },
          {
            $set: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true },
          },
          { upsert: true },
        ),
      ),
    );

    for (const addedUser of newUsers) {
      await createSystemMessage({
        conversationId: groupId,
        actor,
        event: "MEMBER_ADDED",
        targetUser: addedUser,
      });
    }

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(groupId, "group:member-added", {
      groupId: String(groupId),
      addedUserIds: newUsers.map((u) => String(u._id)),
      group: formatted,
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in addGroupMembers:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function removeGroupMember(req, res) {
  try {
    const { groupId, userId: targetUserId } = req.params;
    const actor = req.user;

    if (!isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (String(targetUserId) === String(actor._id)) {
      return res.status(400).json({ message: "Use the leave endpoint to leave the group" });
    }

    const targetMembership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: targetUserId,
      isActive: true,
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user is not an active group member" });
    }

    if (!canRemoveMembers(group, membership, targetMembership)) {
      return res.status(403).json({ message: "Not authorized to remove this member" });
    }

    const targetUser = await User.findById(targetUserId).select("fullName").lean();

    targetMembership.isActive = false;
    targetMembership.role = "MEMBER";
    await targetMembership.save();

    await createSystemMessage({
      conversationId: groupId,
      actor,
      event: "MEMBER_REMOVED",
      targetUser: targetUser ? { _id: targetUserId, fullName: targetUser.fullName } : { _id: targetUserId, fullName: "a member" },
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(
      groupId,
      "group:member-removed",
      {
        groupId: String(groupId),
        removedUserId: String(targetUserId),
        group: formatted,
      },
      [targetUserId],
    );

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in removeGroupMember:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function updateMemberRole(req, res) {
  try {
    const { groupId, userId: targetUserId } = req.params;
    const actor = req.user;
    const nextRole = req.body?.role;

    if (!["ADMIN", "MEMBER"].includes(nextRole)) {
      return res.status(400).json({ message: "Role must be ADMIN or MEMBER" });
    }
    if (!isValidObjectId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role !== "OWNER") {
      return res.status(403).json({ message: "Only the group owner can change member roles" });
    }

    const targetMembership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: targetUserId,
      isActive: true,
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user is not an active member" });
    }
    if (targetMembership.role === "OWNER") {
      return res.status(400).json({ message: "Cannot change owner role; use transfer-ownership" });
    }

    if (targetMembership.role !== nextRole) {
      targetMembership.role = nextRole;
      await targetMembership.save();

      const targetUser = await User.findById(targetUserId).select("fullName").lean();
      await createSystemMessage({
        conversationId: groupId,
        actor,
        event: nextRole === "ADMIN" ? "ADMIN_PROMOTED" : "ADMIN_DEMOTED",
        targetUser: targetUser
          ? { _id: targetUserId, fullName: targetUser.fullName }
          : { _id: targetUserId, fullName: "member" },
      });
    }

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(groupId, "group:member-role-updated", {
      groupId: String(groupId),
      userId: String(targetUserId),
      role: nextRole,
      group: formatted,
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in updateMemberRole:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function leaveGroup(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role === "OWNER") {
      return res.status(400).json({
        message: "Group owner must transfer ownership before leaving the group",
      });
    }

    membership.isActive = false;
    membership.role = "MEMBER";
    await membership.save();

    await createSystemMessage({
      conversationId: groupId,
      actor,
      event: "MEMBER_LEFT",
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(
      groupId,
      "group:member-left",
      {
        groupId: String(groupId),
        userId: String(actor._id),
        group: formatted,
      },
      [actor._id],
    );

    return res.status(200).json({ message: "Left group", groupId: String(groupId) });
  } catch (error) {
    console.error("Error in leaveGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function transferOwnership(req, res) {
  try {
    const { groupId } = req.params;
    const actor = req.user;
    const newOwnerId = typeof req.body?.newOwnerId === "string" ? req.body.newOwnerId.trim() : "";

    if (!isValidObjectId(newOwnerId)) {
      return res.status(400).json({ message: "Invalid newOwnerId" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actor._id,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role !== "OWNER") {
      return res.status(403).json({ message: "Only the current owner can transfer ownership" });
    }

    if (String(newOwnerId) === String(actor._id)) {
      return res.status(400).json({ message: "You are already the group owner" });
    }

    const targetMembership = await ConversationMember.findOne({
      conversationId: groupId,
      userId: newOwnerId,
      isActive: true,
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user must be an active group member" });
    }

    // Perform demote-then-promote so unique active-OWNER partial index is never violated.
    const applyTransfer = async (session = null) => {
      const opts = session ? { session } : undefined;
      await ConversationMember.updateOne(
        { _id: membership._id },
        { $set: { role: "ADMIN" } },
        opts,
      );
      await ConversationMember.updateOne(
        { _id: targetMembership._id },
        { $set: { role: "OWNER" } },
        opts,
      );
    };

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(() => applyTransfer(session));
    } catch (txError) {
      // Standalone MongoDB instances do not support multi-document transactions.
      if (txError?.code === 20 || /replica set/i.test(txError?.message || "")) {
        await applyTransfer(null);
      } else {
        throw txError;
      }
    } finally {
      await session.endSession();
    }

    const newOwnerUser = await User.findById(newOwnerId).select("fullName").lean();
    await createSystemMessage({
      conversationId: groupId,
      actor,
      event: "OWNERSHIP_TRANSFERRED",
      targetUser: newOwnerUser
        ? { _id: newOwnerId, fullName: newOwnerUser.fullName }
        : { _id: newOwnerId, fullName: "member" },
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(groupId, "group:ownership-transferred", {
      groupId: String(groupId),
      previousOwnerId: String(actor._id),
      newOwnerId: String(newOwnerId),
      group: formatted,
    });

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in transferOwnership:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}
