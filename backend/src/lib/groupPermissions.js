import crypto from "node:crypto";
import Conversation from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import Message from "../models/message.model.js";
import { getUserRoom, io } from "./socket.js";

export function hashInvitationToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

export function generateInvitationToken() {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  return { rawToken, tokenHash: hashInvitationToken(rawToken) };
}

function matchesPolicy(policy, role) {
  if (role === "OWNER") return true;
  if (policy === "OWNER_ONLY") return false;
  if (policy === "ADMINS") return role === "ADMIN";
  if (policy === "ALL_MEMBERS") return role === "ADMIN" || role === "MEMBER";
  return false;
}

export function canEditGroupInfo(conversation, membership) {
  if (!membership?.isActive) return false;
  const policy = conversation?.settings?.whoCanEditInfo || "ADMINS";
  return matchesPolicy(policy, membership.role);
}

export function canAddMembers(conversation, membership) {
  if (!membership?.isActive) return false;
  const policy = conversation?.settings?.whoCanAddMembers || "ADMINS";
  return matchesPolicy(policy, membership.role);
}

export function canRemoveMembers(conversation, actorMembership, targetMembership) {
  if (!actorMembership?.isActive || !targetMembership?.isActive) return false;
  if (targetMembership.role === "OWNER") return false;

  const policy = conversation?.settings?.whoCanRemoveMembers || "ADMINS";
  if (!matchesPolicy(policy, actorMembership.role)) return false;

  // ADMIN can only remove MEMBER; OWNER can remove ADMIN or MEMBER
  if (actorMembership.role === "ADMIN" && targetMembership.role !== "MEMBER") {
    return false;
  }

  return true;
}

export function canPinMessagesInGroup(conversation, membership) {
  if (conversation?.type !== "GROUP") return true;
  if (!membership?.isActive) return false;
  const policy = conversation?.settings?.whoCanPinMessages || "ADMINS";
  return matchesPolicy(policy, membership.role);
}

export function canSendMessagesInGroup(conversation, membership) {
  if (conversation?.type !== "GROUP") return true;
  if (!membership?.isActive) return false;
  if (membership.role === "OWNER" || membership.role === "ADMIN") return true;
  return conversation?.settings?.allowMemberMessages !== false;
}

export function canCreateInvitations(conversation, membership) {
  if (!membership?.isActive) return false;
  if (membership.role === "OWNER" || membership.role === "ADMIN") return true;
  return Boolean(conversation?.settings?.allowMemberInvites);
}

export function canManageJoinRequests(membership) {
  return Boolean(membership?.isActive && (membership.role === "OWNER" || membership.role === "ADMIN"));
}

function buildSystemMessageText({ event, actorName, targetName, meta }) {
  switch (event) {
    case "GROUP_CREATED":
      return `${actorName} created the group`;
    case "MEMBER_ADDED":
      return `${actorName} added ${targetName}`;
    case "MEMBER_REMOVED":
      return `${actorName} removed ${targetName}`;
    case "MEMBER_JOINED":
      return `${actorName} joined the group`;
    case "MEMBER_LEFT":
      return `${actorName} left the group`;
    case "ADMIN_PROMOTED":
      return `${actorName} promoted ${targetName} to Admin`;
    case "ADMIN_DEMOTED":
      return `${actorName} demoted ${targetName} to Member`;
    case "OWNERSHIP_TRANSFERRED":
      return `${actorName} transferred ownership to ${targetName}`;
    case "GROUP_NAME_CHANGED":
      return `${actorName} changed the group name to "${meta?.name || ""}"`;
    case "GROUP_DESCRIPTION_CHANGED":
      return `${actorName} updated the group description`;
    case "GROUP_AVATAR_CHANGED":
      return `${actorName} updated the group photo`;
    case "GROUP_SETTINGS_UPDATED":
      return `${actorName} updated group settings`;
    default:
      return `${actorName} updated the group`;
  }
}

export async function createSystemMessage({
  conversationId,
  actor,
  event,
  targetUser = null,
  meta = null,
  emitToRooms = true,
}) {
  const actorName = actor?.fullName || "Someone";
  const targetName = targetUser?.fullName || "";

  const systemData = {
    event,
    actorId: String(actor._id),
    actorName,
    ...(targetUser?._id ? { targetId: String(targetUser._id), targetName } : {}),
    ...(meta ? { meta } : {}),
  };

  const text = buildSystemMessageText({ event, actorName, targetName, meta });

  const message = await Message.create({
    conversationId,
    senderId: actor._id,
    text,
    messageType: "SYSTEM",
    systemData,
    status: "SENT",
  });

  await Conversation.updateOne(
    { _id: conversationId },
    { $set: { lastMessage: message._id, lastMessageAt: message.createdAt } },
  );

  if (emitToRooms) {
    const activeMembers = await ConversationMember.find({
      conversationId,
      isActive: true,
    })
      .select("userId")
      .lean();

    const rooms = activeMembers.map((m) => getUserRoom(m.userId));
    if (rooms.length > 0) {
      io.to(rooms).emit("newMessage", message);
    }
  }

  return message;
}
