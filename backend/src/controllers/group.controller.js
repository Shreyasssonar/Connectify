import prisma from "../lib/prisma.js";
import {
  DEFAULT_MAX_GROUP_MEMBERS,
  GROUP_VISIBILITIES,
  PERMISSION_POLICIES,
  REMOVE_PERMISSION_POLICIES,
} from "../lib/constants.js";
import { hasImageKitConfig, uploadChatMedia } from "../lib/imagekit.js";
import { getUserRoom, io } from "../lib/socket.js";
import {
  canAddMembers,
  canEditGroupInfo,
  canRemoveMembers,
  createSystemMessage,
} from "../lib/groupPermissions.js";
import { isValidId } from "../lib/id.js";
import { getActiveMemberIds } from "../services/conversation.service.js";
import {
  createGroupTransaction,
  deactivateGroupTransaction,
  formatGroupWithMembers,
  requireGroupMembership,
  transferGroupOwnership,
} from "../services/group.service.js";

export { formatGroupWithMembers };

export async function emitToGroupMembers(groupId, event, payload, extraUserIds = []) {
  const activeMemberIds = await getActiveMemberIds(groupId);
  const uniqueIds = new Set([
    ...activeMemberIds.map((id) => String(id)),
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
    const creatorId = String(creator._id);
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

    const otherMemberIds = candidateIds.filter((id) => id !== creatorId);
    for (const id of otherMemberIds) {
      if (!isValidId(id)) {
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
      const existingUsers = await prisma.user.findMany({
        where: { id: { in: otherMemberIds } },
        select: { id: true },
      });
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

    const group = await createGroupTransaction({
      name,
      description,
      avatar: avatarUrl,
      creatorId,
      otherMemberIds,
    });

    await createSystemMessage({
      conversationId: group.id,
      actor: creator,
      event: "GROUP_CREATED",
      emitToRooms: false,
    });

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(group.id, "group:created", formatted);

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
      String(req.user._id),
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
      String(actor._id),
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

    const updates = {};
    const eventsToLog = [];

    if (req.body?.name !== undefined) {
      const nextName = String(req.body.name || "").trim();
      if (!nextName || nextName.length > 100) {
        return res.status(400).json({ message: "Group name must be between 1 and 100 characters" });
      }
      if (nextName !== group.name) {
        updates.name = nextName;
        eventsToLog.push({ event: "GROUP_NAME_CHANGED", meta: { name: nextName } });
      }
    }

    if (req.body?.description !== undefined) {
      const nextDesc = String(req.body.description || "").trim();
      if (nextDesc.length > 500) {
        return res.status(400).json({ message: "Description must be at most 500 characters" });
      }
      if (nextDesc !== group.description) {
        updates.description = nextDesc;
        eventsToLog.push({ event: "GROUP_DESCRIPTION_CHANGED" });
      }
    }

    if (req.file) {
      if (!hasImageKitConfig()) {
        return res.status(500).json({ message: "Media upload is not configured" });
      }
      updates.avatar = await uploadChatMedia(req.file);
      eventsToLog.push({ event: "GROUP_AVATAR_CHANGED" });
    } else if (req.body?.avatar !== undefined) {
      updates.avatar = String(req.body.avatar || "").trim();
      eventsToLog.push({ event: "GROUP_AVATAR_CHANGED" });
    }

    if (hasSettingsChange) {
      const incoming = req.body.settings;
      if (typeof incoming !== "object" || incoming === null) {
        return res.status(400).json({ message: "Invalid settings payload" });
      }

      const nextSettings = { ...(group.settings || {}) };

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

      updates.settings = nextSettings;
      eventsToLog.push({ event: "GROUP_SETTINGS_UPDATED" });
    }

    const updatedGroup = await prisma.conversation.update({
      where: { id: group.id },
      data: updates,
    });

    for (const item of eventsToLog) {
      await createSystemMessage({
        conversationId: group.id,
        actor,
        event: item.event,
        meta: item.meta,
      });
    }

    const formatted = await formatGroupWithMembers(updatedGroup);
    await emitToGroupMembers(group.id, "group:updated", formatted);

    return res.status(200).json(formatted);
  } catch (error) {
    console.error("Error in updateGroup:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
}

export async function deleteGroup(req, res) {
  try {
    const { groupId } = req.params;
    const actorId = String(req.user._id);
    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      actorId,
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role !== "OWNER") {
      return res.status(403).json({ message: "Only the group owner can deactivate the group" });
    }

    const memberIds = await getActiveMemberIds(groupId);
    await deactivateGroupTransaction(groupId, actorId);

    const rooms = memberIds.map((id) => getUserRoom(id));
    if (rooms.length > 0) {
      io.to(rooms).emit("group:updated", {
        _id: String(group.id),
        isActive: false,
      });
    }

    return res.status(200).json({ message: "Group deactivated", groupId: String(group.id) });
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
      String(req.user._id),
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
      String(actor._id),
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
      if (!isValidId(id)) {
        return res.status(400).json({ message: `Invalid user ID: ${id}` });
      }
    }

    const [usersToAdd, currentActiveMembers] = await Promise.all([
      prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, fullName: true, email: true, profilePic: true },
      }),
      prisma.conversationMember.findMany({
        where: { conversationId: groupId, isActive: true },
      }),
    ]);

    if (usersToAdd.length !== userIds.length) {
      return res.status(404).json({ message: "One or more users not found" });
    }

    const activeIds = new Set(currentActiveMembers.map((m) => String(m.userId)));
    const newUsers = usersToAdd.filter((u) => !activeIds.has(String(u.id)));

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
        prisma.conversationMember.upsert({
          where: {
            conversationId_userId: { conversationId: groupId, userId: u.id },
          },
          update: { role: "MEMBER", joinedAt: now, lastReadAt: now, isActive: true },
          create: {
            conversationId: groupId,
            userId: u.id,
            role: "MEMBER",
            joinedAt: now,
            lastReadAt: now,
            isActive: true,
          },
        }),
      ),
    );

    for (const addedUser of newUsers) {
      await createSystemMessage({
        conversationId: groupId,
        actor,
        event: "MEMBER_ADDED",
        targetUser: { _id: addedUser.id, fullName: addedUser.fullName },
      });
    }

    const formatted = await formatGroupWithMembers(group);
    await emitToGroupMembers(groupId, "group:member-added", {
      groupId: String(groupId),
      addedUserIds: newUsers.map((u) => String(u.id)),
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

    if (!isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      String(actor._id),
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (String(targetUserId) === String(actor._id)) {
      return res.status(400).json({ message: "Use the leave endpoint to leave the group" });
    }

    const targetMembership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: targetUserId, isActive: true },
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user is not an active group member" });
    }

    if (!canRemoveMembers(group, membership, targetMembership)) {
      return res.status(403).json({ message: "Not authorized to remove this member" });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { fullName: true },
    });

    await prisma.conversationMember.update({
      where: { id: targetMembership.id },
      data: { isActive: false, role: "MEMBER" },
    });

    await createSystemMessage({
      conversationId: groupId,
      actor,
      event: "MEMBER_REMOVED",
      targetUser: targetUser
        ? { _id: targetUserId, fullName: targetUser.fullName }
        : { _id: targetUserId, fullName: "a member" },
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
    if (!isValidId(targetUserId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      String(actor._id),
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role !== "OWNER") {
      return res.status(403).json({ message: "Only the group owner can change member roles" });
    }

    const targetMembership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: targetUserId, isActive: true },
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user is not an active member" });
    }
    if (targetMembership.role === "OWNER") {
      return res.status(400).json({ message: "Cannot change owner role; use transfer-ownership" });
    }

    if (targetMembership.role !== nextRole) {
      await prisma.conversationMember.update({
        where: { id: targetMembership.id },
        data: { role: nextRole },
      });

      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { fullName: true },
      });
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
      String(actor._id),
    );
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    if (membership.role === "OWNER") {
      return res.status(400).json({
        message: "Group owner must transfer ownership before leaving the group",
      });
    }

    await prisma.conversationMember.update({
      where: { id: membership.id },
      data: { isActive: false, role: "MEMBER" },
    });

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

    if (!isValidId(newOwnerId)) {
      return res.status(400).json({ message: "Invalid newOwnerId" });
    }

    const { group, membership, errorStatus, errorMessage } = await requireGroupMembership(
      groupId,
      String(actor._id),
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

    const targetMembership = await prisma.conversationMember.findFirst({
      where: { conversationId: groupId, userId: newOwnerId, isActive: true },
    });
    if (!targetMembership) {
      return res.status(404).json({ message: "Target user must be an active group member" });
    }

    await transferGroupOwnership({
      ownerMembershipId: membership.id,
      targetMembershipId: targetMembership.id,
    });

    const newOwnerUser = await prisma.user.findUnique({
      where: { id: newOwnerId },
      select: { fullName: true },
    });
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
