import { useMediaQuery } from "./useMediaQuery";
import { formatMessageTime } from "../lib/utils";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";

// John Doe -> JD
export function getInitials(name) {
  return String(name || "")
    .split(" ")
    .filter(Boolean)
    .map((namePart) => namePart[0])
    .join("");
}

export function deriveContactsFromConversations(conversations, authUserId) {
  const map = new Map();
  for (const conv of conversations || []) {
    if (!conv || !Array.isArray(conv.members)) continue;
    for (const member of conv.members) {
      const id = String(member?._id || member?.id || "");
      if (!id || id === String(authUserId)) continue;
      if (!map.has(id)) {
        map.set(id, {
          _id: id,
          fullName: member.fullName || "User",
          email: member.email || "",
          username: member.username || "",
          profilePic: member.profilePic || "",
        });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function getConversationDisplay(conversation, authUser, onlineUsers) {
  if (!conversation) return null;

  const members = Array.isArray(conversation.members) ? conversation.members : [];
  if (conversation.type === "GROUP") {
    const name = conversation.name || "Group Chat";
    const otherMembers = members.filter((m) => String(m._id) !== String(authUser?._id));
    const onlineMembers = otherMembers.filter((m) => onlineUsers.includes(String(m._id)));
    return {
      name,
      subtitle: `${members.length} members • ${onlineMembers.length} online`,
      avatarUrl: conversation.avatar || "",
      initials: getInitials(name),
      isOnline: onlineMembers.length > 0,
      onlineCount: onlineMembers.length,
      memberCount: members.length,
    };
  }

  const peer =
    members.find((m) => String(m._id) !== String(authUser?._id)) ||
    members[0] || { fullName: "Direct Chat", email: "", profilePic: "" };

  return {
    name: peer.fullName || "Direct Chat",
    subtitle: peer.email || "",
    avatarUrl: peer.profilePic || "",
    initials: getInitials(peer.fullName || "DC"),
    isOnline: peer._id ? onlineUsers.includes(String(peer._id)) : false,
    onlineCount: peer._id && onlineUsers.includes(String(peer._id)) ? 1 : 0,
    memberCount: members.length,
  };
}

function mapConversationToViewModel({
  conversation,
  messages,
  authUser,
  onlineUsers,
  pinnedMessages,
  typingUserIds,
}) {
  const members = Array.isArray(conversation.members) ? conversation.members : [];
  const memberNameById = new Map(members.map((m) => [String(m._id), m.fullName || "Someone"]));
  const pinnedIds = new Set(
    (pinnedMessages || []).map((p) => String(p.messageId?._id || p.messageId)),
  );
  const myMembership = members.find((m) => String(m._id) === String(authUser?._id));
  const myRole = myMembership?.role || "MEMBER";

  const canSendMessages =
    conversation.type !== "GROUP" ||
    myRole === "OWNER" ||
    myRole === "ADMIN" ||
    conversation.settings?.allowMemberMessages !== false;

  const mappedMessages = messages.map((message) => {
    const senderId = String(message.senderId?._id || message.senderId);
    const replyTarget = message.replyTo && typeof message.replyTo === "object" ? message.replyTo : null;

    return {
      id: message._id,
      clientTempId: message.clientTempId || null,
      error: message._error || null,
      conversationId: message.conversationId || conversation._id,
      senderId,
      senderName: memberNameById.get(senderId) || "User",
      role: senderId === String(authUser?._id) ? "me" : "them",
      messageType: message.messageType || "TEXT",
      systemData: message.systemData || null,
      text: message.text || "",
      time: formatMessageTime(message.createdAt),
      createdAt: message.createdAt,
      imageUrl: message.image,
      videoUrl: message.video,
      audioUrl: message.audio || null,
      audioMimeType: message.audioMimeType || null,
      audioSize: message.audioSize ?? null,
      audioDuration: message.audioDuration ?? null,
      fileUrl: message.fileUrl || null,
      fileName: message.fileName || null,
      fileMimeType: message.fileMimeType || null,
      fileSize: message.fileSize ?? null,
      status: message.status || "SENT",
      readBy: Array.isArray(message.readBy) ? message.readBy : [],
      reactions: Array.isArray(message.reactions) ? message.reactions : [],
      replyTo: replyTarget
        ? {
            id: replyTarget._id,
            text: replyTarget.deletedAt ? "This message was deleted" : replyTarget.text || "",
            hasMedia: Boolean(
              replyTarget.image || replyTarget.video || replyTarget.audio || replyTarget.fileUrl,
            ),
            senderName: memberNameById.get(String(replyTarget.senderId)) || "User",
            isDeleted: Boolean(replyTarget.deletedAt),
          }
        : null,
      forwardedFrom: message.forwardedFrom?.messageId ? message.forwardedFrom : null,
      editedAt: message.editedAt || null,
      deletedAt: message.deletedAt || null,
      isPinned: pinnedIds.has(String(message._id)),
    };
  });

  const peer = getConversationDisplay(conversation, authUser, onlineUsers);
  const typingNames = (typingUserIds || [])
    .filter((id) => String(id) !== String(authUser?._id))
    .map((id) => memberNameById.get(String(id)) || "Someone");

  return {
    id: conversation._id,
    type: conversation.type || "DIRECT",
    description: conversation.description || "",
    settings: conversation.settings || {},
    myRole,
    canSendMessages,
    members,
    peer,
    typingNames,
    messages: mappedMessages,
  };
}

export function useSelectedConversation() {
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const conversations = useChatStore((state) => state.conversations);
  const messages = useChatStore((state) => state.messages);
  const pinnedMessages = useChatStore((state) => state.pinnedMessages);
  const typingUsersByConversation = useChatStore((state) => state.typingUsersByConversation);

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  const isLargeScreen = useMediaQuery("(min-width: 1024px)");

  const selectedConversation = activeConversationId
    ? conversations.find((conv) => String(conv._id) === String(activeConversationId)) || null
    : null;

  const typingUserIds = activeConversationId
    ? typingUsersByConversation[String(activeConversationId)] || []
    : [];

  const activeConversation = selectedConversation
    ? mapConversationToViewModel({
        conversation: selectedConversation,
        messages,
        authUser,
        onlineUsers,
        pinnedMessages,
        typingUserIds,
      })
    : null;

  return {
    activeConversation,
    activeConversationId,
    isLargeScreen,
  };
}
