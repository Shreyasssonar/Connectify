import { create } from "zustand";

import { axiosInstance } from "../lib/axios.js";
import { useAuthStore } from "./useAuthStore.js";
import toast from "react-hot-toast";

let lastTypingEmitAt = 0;

export function reconcileSentMessage(messages, createdMessage, clientTempId = "") {
  const canonicalId = String(createdMessage?._id || "");
  const tempKey = clientTempId || createdMessage?.clientTempId || "";

  let replaced = false;
  const next = [];

  for (const msg of messages) {
    const msgId = String(msg._id || "");
    const msgTempId = msg.clientTempId || "";

    if (canonicalId && msgId === canonicalId) {
      if (!replaced) {
        next.push(createdMessage);
        replaced = true;
      }
      continue;
    }

    if (tempKey && (msgTempId === tempKey || msgId === tempKey)) {
      if (!replaced) {
        next.push(createdMessage);
        replaced = true;
      }
      continue;
    }

    next.push(msg);
  }

  if (!replaced) {
    next.push(createdMessage);
  }
  return next;
}

export const useChatStore = create((set, get) => ({
      users: [],
      conversations: [],
      messages: [],
      selectedUser: null,
      isConversationsLoading: false,
      isUsersLoading: false,
      isMessagesLoading: false,
      activeConversationId: null,
      searchQuery: "",
      sidebarTab: "chats",
      composerText: "",
      isSendingMedia: false,

      // Phase 3 state
      typingUsersByConversation: {},
      replyingTo: null,
      editingMessage: null,
      forwardingMessage: null,
      pinnedMessages: [],
      isPinsPanelOpen: false,
      isSearchOpen: false,
      searchMessagesQuery: "",
      searchResults: [],
      isSearchingMessages: false,
      highlightedMessageId: null,

      // Phase 4 group state
      isCreateGroupOpen: false,
      isGroupInfoOpen: false,
      groupInvitations: [],
      groupJoinRequests: [],

      setCreateGroupOpen: (open) =>
        set((state) => ({
          isCreateGroupOpen: typeof open === "boolean" ? open : !state.isCreateGroupOpen,
        })),
      setGroupInfoOpen: (open) =>
        set((state) => ({
          isGroupInfoOpen: typeof open === "boolean" ? open : !state.isGroupInfoOpen,
        })),

      setReplyingTo: (replyingTo) => set({ replyingTo, editingMessage: null }),
      clearReplyingTo: () => set({ replyingTo: null }),
      setEditingMessage: (editingMessage) =>
        set({
          editingMessage,
          replyingTo: null,
          composerText: editingMessage?.text || "",
        }),
      clearEditingMessage: () => set({ editingMessage: null, composerText: "" }),
      setForwardingMessage: (forwardingMessage) => set({ forwardingMessage }),
      togglePinsPanel: (open) =>
        set((state) => ({
          isPinsPanelOpen: typeof open === "boolean" ? open : !state.isPinsPanelOpen,
        })),
      toggleSearchPanel: (open) =>
        set((state) => ({
          isSearchOpen: typeof open === "boolean" ? open : !state.isSearchOpen,
          ...(open === false ? { searchMessagesQuery: "", searchResults: [] } : {}),
        })),
      setHighlightedMessageId: (highlightedMessageId) => set({ highlightedMessageId }),

      getUsers: async () => {
        set({ isUsersLoading: true });
        try {
          const res = await axiosInstance.get("/messages/users");
          set((state) => ({
            users: res.data,
            selectedUser:
              state.selectedUser && res.data.some((user) => user._id === state.selectedUser._id)
                ? state.selectedUser
                : null,
          }));
        } catch (error) {
          console.log("Error in get Users", error.message);
        } finally {
          set({ isUsersLoading: false });
        }
      },

      getConversations: async () => {
        set({ isConversationsLoading: true });
        try {
          const res = await axiosInstance.get("/conversations");
          set({ conversations: res.data });
        } catch (error) {
          console.log("Error in getConversations", error.message);
        } finally {
          set({ isConversationsLoading: false });
        }
      },

      openDirectConversation: async (userId) => {
        if (!userId) return null;
        try {
          const res = await axiosInstance.post(`/conversations/direct/${userId}`);
          const conversation = res.data;

          set((state) => {
            const exists = state.conversations.some(
              (c) => String(c._id) === String(conversation._id),
            );
            return {
              conversations: exists
                ? state.conversations.map((c) =>
                    String(c._id) === String(conversation._id) ? conversation : c,
                  )
                : [conversation, ...state.conversations],
              activeConversationId: conversation._id,
              messages:
                String(state.activeConversationId) === String(conversation._id)
                  ? state.messages
                  : [],
              replyingTo: null,
              editingMessage: null,
            };
          });

          return conversation;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to open conversation");
          return null;
        }
      },

      deleteConversation: async (conversationId) => {
        if (!conversationId) return false;
        try {
          await axiosInstance.delete(`/conversations/${conversationId}`);
          set((state) => {
            const isCurrent = String(state.activeConversationId) === String(conversationId);
            return {
              conversations: state.conversations.filter(
                (c) => String(c._id) !== String(conversationId),
              ),
              activeConversationId: isCurrent ? null : state.activeConversationId,
              messages: isCurrent ? [] : state.messages,
              pinnedMessages: isCurrent ? [] : state.pinnedMessages,
              replyingTo: isCurrent ? null : state.replyingTo,
              editingMessage: isCurrent ? null : state.editingMessage,
              isGroupInfoOpen: isCurrent ? false : state.isGroupInfoOpen,
            };
          });
          toast.success("Conversation removed from your chat list");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to delete conversation");
          return false;
        }
      },

      getMessages: async (conversationId) => {
        if (!conversationId) return;
        set({ isMessagesLoading: true });
        try {
          const res = await axiosInstance.get(`/conversations/${conversationId}/messages`);
          const loadedMessages = Array.isArray(res.data) ? res.data : res.data?.messages || [];
          set({ messages: loadedMessages });
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to load messages");
        } finally {
          set({ isMessagesLoading: false });
        }
      },

      getPinnedMessages: async (conversationId) => {
        if (!conversationId) return;
        try {
          const res = await axiosInstance.get(`/conversations/${conversationId}/pins`);
          set({ pinnedMessages: res.data?.pinnedMessages || [] });
        } catch (error) {
          console.log("Error in getPinnedMessages:", error.message);
        }
      },

      markConversationAsRead: async (conversationId) => {
        if (!conversationId) return;
        try {
          await axiosInstance.post(`/conversations/${conversationId}/read`);
        } catch {
          // Non-fatal background sync
        }
      },

      emitTypingStart: (conversationId) => {
        if (!conversationId) return;
        const now = Date.now();
        if (now - lastTypingEmitAt < 1800) return;
        lastTypingEmitAt = now;

        const socket = useAuthStore.getState().socket;
        if (socket?.connected) {
          socket.emit("typing:start", { conversationId });
        }
      },

      emitTypingStop: (conversationId) => {
        if (!conversationId) return;
        lastTypingEmitAt = 0;

        const socket = useAuthStore.getState().socket;
        if (socket?.connected) {
          socket.emit("typing:stop", { conversationId });
        }
      },

      sendMessage: async (messageData, options = {}) => {
        const { activeConversationId, replyingTo } = get();
        const targetConversationId = options.conversationId || activeConversationId;
        if (!targetConversationId) return false;

        const authUser = useAuthStore.getState().authUser;
        const clientTempId =
          options.clientTempId ||
          `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const isForm = messageData instanceof FormData;
        const textValue = isForm ? "" : String(messageData?.text || "");
        const replySnapshot = options.replyTo !== undefined ? options.replyTo : replyingTo;

        const optimisticMessage = {
          _id: clientTempId,
          id: clientTempId,
          clientTempId,
          conversationId: targetConversationId,
          senderId: authUser?._id || "me",
          text: textValue,
          messageType: isForm ? "FILE" : "TEXT",
          fileName: options.previewFileName || null,
          fileSize: options.previewFileSize || null,
          status: "PENDING",
          createdAt: new Date().toISOString(),
          replyTo: replySnapshot
            ? {
                _id: replySnapshot.id,
                text: replySnapshot.text,
                senderId: replySnapshot.senderId,
              }
            : null,
          _retryData: {
            messageData,
            conversationId: targetConversationId,
            replyTo: replySnapshot || null,
            previewFileName: options.previewFileName || null,
            previewFileSize: options.previewFileSize || null,
          },
        };

        // Immediately clear composer & insert/update optimistic message
        set((state) => {
          const exists = state.messages.some(
            (m) => m.clientTempId === clientTempId || String(m._id) === clientTempId,
          );
          const nextMessages = exists
            ? state.messages.map((m) =>
                m.clientTempId === clientTempId || String(m._id) === clientTempId
                  ? { ...m, status: "PENDING", _error: null }
                  : m,
              )
            : [...state.messages, optimisticMessage];

          return {
            messages: nextMessages,
            ...(options.isRetry ? {} : { composerText: "", replyingTo: null }),
          };
        });

        // Offline check: do not pretend message was sent
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          set((state) => ({
            messages: state.messages.map((m) =>
              m.clientTempId === clientTempId || String(m._id) === clientTempId
                ? { ...m, status: "FAILED", _error: "You are offline" }
                : m,
            ),
          }));
          toast.error("You are offline. Message saved as failed — retry when connected.");
          return false;
        }

        try {
          const socketId = useAuthStore.getState().socket?.id;
          let payload = messageData;

          if (replySnapshot?.id) {
            if (payload instanceof FormData) {
              if (!payload.has("replyTo")) {
                payload.append("replyTo", replySnapshot.id);
              }
            } else {
              payload = { ...payload, replyTo: replySnapshot.id };
            }
          }

          const headers = {
            ...(socketId ? { "x-socket-id": socketId } : {}),
            "x-client-temp-id": clientTempId,
          };

          const config = {
            headers,
            ...(typeof options.onUploadProgress === "function"
              ? { onUploadProgress: options.onUploadProgress }
              : {}),
          };

          const res = await axiosInstance.post(
            `/conversations/${targetConversationId}/messages`,
            payload,
            config,
          );
          const createdMessage = res.data;

          set((state) => ({
            messages: reconcileSentMessage(state.messages, createdMessage, clientTempId),
          }));

          get().emitTypingStop(targetConversationId);
          get().getConversations();
          return true;
        } catch (error) {
          const errMsg = error.response?.data?.message || "Failed to send message";
          set((state) => ({
            messages: state.messages.map((m) =>
              m.clientTempId === clientTempId || String(m._id) === clientTempId
                ? { ...m, status: "FAILED", _error: errMsg }
                : m,
            ),
          }));
          toast.error(errMsg);
          return false;
        }
      },

      retryMessage: async (clientTempId) => {
        const failed = get().messages.find(
          (m) => m.clientTempId === clientTempId || String(m._id) === String(clientTempId),
        );
        if (!failed || !failed._retryData || failed.status === "PENDING") return false;
        return get().sendMessage(failed._retryData.messageData, {
          clientTempId: failed.clientTempId || String(failed._id),
          conversationId: failed._retryData.conversationId,
          replyTo: failed._retryData.replyTo,
          previewFileName: failed._retryData.previewFileName,
          previewFileSize: failed._retryData.previewFileSize,
          isRetry: true,
        });
      },

      discardFailedMessage: (clientTempId) => {
        set((state) => ({
          messages: state.messages.filter(
            (m) => m.clientTempId !== clientTempId && String(m._id) !== String(clientTempId),
          ),
        }));
      },

      editMessage: async (conversationId, messageId, text) => {
        const trimmed = String(text || "").trim();
        if (!conversationId || !messageId || !trimmed) return false;

        try {
          const res = await axiosInstance.patch(
            `/conversations/${conversationId}/messages/${messageId}`,
            { text: trimmed },
          );
          const updated = res.data;
          set((state) => ({
            messages: state.messages.map((m) =>
              String(m._id) === String(messageId)
                ? { ...m, text: updated.text, editedAt: updated.editedAt }
                : m,
            ),
            editingMessage: null,
            composerText: "",
          }));
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to edit message");
          return false;
        }
      },

      deleteMessage: async (conversationId, messageId, scope = "everyone") => {
        if (!conversationId || !messageId) return false;
        try {
          const res = await axiosInstance.delete(
            `/conversations/${conversationId}/messages/${messageId}?scope=${scope}`,
          );
          const data = res.data;
          set((state) => ({
            messages:
              data.scope === "me"
                ? state.messages.filter((m) => String(m._id) !== String(messageId))
                : state.messages.map((m) =>
                    String(m._id) === String(messageId)
                      ? {
                          ...m,
                          text: "",
                          image: undefined,
                          video: undefined,
                          audio: undefined,
                          fileUrl: undefined,
                          fileName: undefined,
                          reactions: [],
                          deletedAt: data.deletedAt || new Date().toISOString(),
                        }
                      : m,
                  ),
          }));
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to delete message");
          return false;
        }
      },

      reactToMessage: async (conversationId, messageId, emoji) => {
        if (!conversationId || !messageId || !emoji) return false;
        try {
          const res = await axiosInstance.post(
            `/conversations/${conversationId}/messages/${messageId}/reactions`,
            { emoji },
          );
          const reactions = res.data?.reactions || [];
          set((state) => ({
            messages: state.messages.map((m) =>
              String(m._id) === String(messageId) ? { ...m, reactions } : m,
            ),
          }));
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to update reaction");
          return false;
        }
      },

      forwardMessage: async (sourceConversationId, messageId, targetConversationIds) => {
        if (!sourceConversationId || !messageId || !targetConversationIds?.length) return false;
        try {
          await axiosInstance.post(
            `/conversations/${sourceConversationId}/messages/${messageId}/forward`,
            { targetConversationIds },
          );
          toast.success(
            `Forwarded to ${targetConversationIds.length} conversation${
              targetConversationIds.length > 1 ? "s" : ""
            }`,
          );
          set({ forwardingMessage: null });
          get().getConversations();
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to forward message");
          return false;
        }
      },

      pinMessage: async (conversationId, messageId) => {
        if (!conversationId || !messageId) return false;
        try {
          const res = await axiosInstance.post(
            `/conversations/${conversationId}/pins/${messageId}`,
          );
          set({ pinnedMessages: res.data?.pinnedMessages || [] });
          toast.success("Message pinned");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to pin message");
          return false;
        }
      },

      unpinMessage: async (conversationId, messageId) => {
        if (!conversationId || !messageId) return false;
        try {
          const res = await axiosInstance.delete(
            `/conversations/${conversationId}/pins/${messageId}`,
          );
          set({ pinnedMessages: res.data?.pinnedMessages || [] });
          toast.success("Message unpinned");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to unpin message");
          return false;
        }
      },

      searchMessages: async (query, conversationId = "") => {
        const trimmed = String(query || "").trim();
        set({ searchMessagesQuery: query });

        if (!trimmed) {
          set({ searchResults: [], isSearchingMessages: false });
          return;
        }

        set({ isSearchingMessages: true });
        try {
          const params = new URLSearchParams({ q: trimmed, limit: "20" });
          if (conversationId) params.set("conversationId", conversationId);

          const res = await axiosInstance.get(`/conversations/search?${params.toString()}`);
          set({ searchResults: res.data?.results || [] });
        } catch (error) {
          toast.error(error.response?.data?.message || "Search failed");
        } finally {
          set({ isSearchingMessages: false });
        }
      },

      jumpToMessage: async (conversationId, messageId) => {
        if (!conversationId || !messageId) return;
        const currentConvId = get().activeConversationId;
        if (String(currentConvId) !== String(conversationId)) {
          set({ activeConversationId: conversationId, messages: [] });
          await get().getMessages(conversationId);
        }
        set({ highlightedMessageId: String(messageId), isSearchOpen: false });
        setTimeout(() => {
          if (get().highlightedMessageId === String(messageId)) {
            set({ highlightedMessageId: null });
          }
        }, 2500);
      },

      subscribeToMessages: (conversationId) => {
        if (!conversationId) return;

        const socket = useAuthStore.getState().socket;
        if (!socket) return;

        const events = [
          "newMessage",
          "message:status",
          "message:reaction",
          "message:updated",
          "message:deleted",
          "conversation:pins-updated",
          "typing:start",
          "typing:stop",
        ];
        events.forEach((ev) => socket.off(ev));

        socket.on("newMessage", (newMessage) => {
          const isForActiveConversation =
            String(newMessage.conversationId) === String(conversationId);

          if (isForActiveConversation) {
            set((state) => ({
              messages: reconcileSentMessage(
                state.messages,
                newMessage,
                newMessage.clientTempId || "",
              ),
            }));

            const authUserId = useAuthStore.getState().authUser?._id;
            if (authUserId && String(newMessage.senderId) !== String(authUserId)) {
              get().markConversationAsRead(conversationId);
            }
          }

          get().getConversations();
        });

        socket.on("message:status", (payload) => {
          if (String(payload?.conversationId) !== String(conversationId)) return;
          const updatesById = new Map(
            (payload?.updates || []).map((u) => [String(u.messageId), u]),
          );
          if (updatesById.size === 0) return;

          set((state) => ({
            messages: state.messages.map((m) => {
              const update = updatesById.get(String(m._id));
              if (!update) return m;
              const prevReadBy = Array.isArray(m.readBy) ? m.readBy : [];
              const hasUser = update.readByEntry
                ? prevReadBy.some((r) => String(r.userId) === String(update.readByEntry.userId))
                : true;
              return {
                ...m,
                status: update.status || m.status,
                readBy:
                  update.readByEntry && !hasUser
                    ? [...prevReadBy, update.readByEntry]
                    : prevReadBy,
              };
            }),
          }));
        });

        socket.on("message:reaction", (payload) => {
          if (String(payload?.conversationId) !== String(conversationId)) return;
          set((state) => ({
            messages: state.messages.map((m) =>
              String(m._id) === String(payload.messageId)
                ? { ...m, reactions: payload.reactions || [] }
                : m,
            ),
          }));
        });

        socket.on("message:updated", (payload) => {
          if (String(payload?.conversationId) !== String(conversationId)) return;
          set((state) => ({
            messages: state.messages.map((m) =>
              String(m._id) === String(payload.messageId)
                ? { ...m, text: payload.text, editedAt: payload.editedAt }
                : m,
            ),
          }));
        });

        socket.on("message:deleted", (payload) => {
          if (String(payload?.conversationId) !== String(conversationId)) return;
          set((state) => ({
            messages:
              payload.scope === "me"
                ? state.messages.filter((m) => String(m._id) !== String(payload.messageId))
                : state.messages.map((m) =>
                    String(m._id) === String(payload.messageId)
                      ? {
                          ...m,
                          text: "",
                          image: undefined,
                          video: undefined,
                          audio: undefined,
                          fileUrl: undefined,
                          fileName: undefined,
                          reactions: [],
                          deletedAt: payload.deletedAt || new Date().toISOString(),
                        }
                      : m,
                  ),
          }));
        });

        socket.on("conversation:pins-updated", (payload) => {
          if (String(payload?.conversationId) !== String(conversationId)) return;
          set({ pinnedMessages: payload.pinnedMessages || [] });
        });

        socket.on("typing:start", (payload) => {
          const convId = String(payload?.conversationId || "");
          const typingUserId = String(payload?.userId || "");
          if (!convId || !typingUserId) return;

          set((state) => {
            const current = state.typingUsersByConversation[convId] || [];
            if (current.includes(typingUserId)) return state;
            return {
              typingUsersByConversation: {
                ...state.typingUsersByConversation,
                [convId]: [...current, typingUserId],
              },
            };
          });
        });

        socket.on("typing:stop", (payload) => {
          const convId = String(payload?.conversationId || "");
          const typingUserId = String(payload?.userId || "");
          if (!convId || !typingUserId) return;

          set((state) => {
            const current = state.typingUsersByConversation[convId] || [];
            if (!current.includes(typingUserId)) return state;
            return {
              typingUsersByConversation: {
                ...state.typingUsersByConversation,
                [convId]: current.filter((id) => id !== typingUserId),
              },
            };
          });
        });
      },

      unsubscribeFromMessages: () => {
        const socket = useAuthStore.getState().socket;
        if (!socket) return;
        const events = [
          "newMessage",
          "message:status",
          "message:reaction",
          "message:updated",
          "message:deleted",
          "conversation:pins-updated",
          "typing:start",
          "typing:stop",
        ];
        events.forEach((ev) => socket.off(ev));
      },

      setSelectedUser: (selectedUser) => set({ selectedUser }),

      setActiveConversationId: (activeConversationId) => {
        set((state) => ({
          activeConversationId,
          messages: activeConversationId ? state.messages : [],
          replyingTo: null,
          editingMessage: null,
          pinnedMessages: [],
          isPinsPanelOpen: false,
        }));
      },

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setComposerText: (composerText) => set({ composerText }),

      // Phase 4 group management actions
      createGroup: async (formData) => {
        try {
          const res = await axiosInstance.post("/groups", formData);
          const group = res.data;
          set((state) => {
            const exists = state.conversations.some((c) => String(c._id) === String(group._id));
            return {
              conversations: exists
                ? state.conversations.map((c) => (String(c._id) === String(group._id) ? group : c))
                : [group, ...state.conversations],
              activeConversationId: group._id,
              messages: [],
              isCreateGroupOpen: false,
            };
          });
          toast.success(`Group "${group.name}" created`);
          return group;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to create group");
          return null;
        }
      },

      updateGroup: async (groupId, data) => {
        try {
          const res = await axiosInstance.patch(`/groups/${groupId}`, data);
          const updated = res.data;
          set((state) => ({
            conversations: state.conversations.map((c) =>
              String(c._id) === String(groupId) ? { ...c, ...updated } : c,
            ),
          }));
          toast.success("Group updated");
          return updated;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to update group");
          return null;
        }
      },

      deleteGroup: async (groupId) => {
        try {
          await axiosInstance.delete(`/groups/${groupId}`);
          set((state) => ({
            conversations: state.conversations.filter((c) => String(c._id) !== String(groupId)),
            activeConversationId:
              String(state.activeConversationId) === String(groupId)
                ? null
                : state.activeConversationId,
            isGroupInfoOpen: false,
          }));
          toast.success("Group deactivated");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to deactivate group");
          return false;
        }
      },

      addGroupMembers: async (groupId, userIds) => {
        try {
          const res = await axiosInstance.post(`/groups/${groupId}/members`, { userIds });
          const updated = res.data;
          set((state) => ({
            conversations: state.conversations.map((c) =>
              String(c._id) === String(groupId) ? { ...c, ...updated } : c,
            ),
          }));
          toast.success("Members added");
          return updated;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to add members");
          return null;
        }
      },

      removeGroupMember: async (groupId, userId) => {
        try {
          const res = await axiosInstance.delete(`/groups/${groupId}/members/${userId}`);
          const updated = res.data;
          set((state) => ({
            conversations: state.conversations.map((c) =>
              String(c._id) === String(groupId) ? { ...c, ...updated } : c,
            ),
          }));
          toast.success("Member removed");
          return updated;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to remove member");
          return null;
        }
      },

      updateMemberRole: async (groupId, userId, role) => {
        try {
          const res = await axiosInstance.patch(`/groups/${groupId}/members/${userId}/role`, {
            role,
          });
          const updated = res.data;
          set((state) => ({
            conversations: state.conversations.map((c) =>
              String(c._id) === String(groupId) ? { ...c, ...updated } : c,
            ),
          }));
          toast.success(`Role updated to ${role}`);
          return updated;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to update role");
          return null;
        }
      },

      leaveGroup: async (groupId) => {
        try {
          await axiosInstance.post(`/groups/${groupId}/leave`);
          set((state) => ({
            conversations: state.conversations.filter((c) => String(c._id) !== String(groupId)),
            activeConversationId:
              String(state.activeConversationId) === String(groupId)
                ? null
                : state.activeConversationId,
            isGroupInfoOpen: false,
          }));
          toast.success("Left group");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to leave group");
          return false;
        }
      },

      transferOwnership: async (groupId, newOwnerId) => {
        try {
          const res = await axiosInstance.post(`/groups/${groupId}/transfer-ownership`, {
            newOwnerId,
          });
          const updated = res.data;
          set((state) => ({
            conversations: state.conversations.map((c) =>
              String(c._id) === String(groupId) ? { ...c, ...updated } : c,
            ),
          }));
          toast.success("Ownership transferred");
          return updated;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to transfer ownership");
          return null;
        }
      },

      getGroupInvitations: async (groupId) => {
        try {
          const res = await axiosInstance.get(`/groups/${groupId}/invitations`);
          set({ groupInvitations: res.data?.invitations || [] });
        } catch {
          set({ groupInvitations: [] });
        }
      },

      createGroupInvitation: async (groupId, options = {}) => {
        try {
          const res = await axiosInstance.post(`/groups/${groupId}/invitations`, options);
          await get().getGroupInvitations(groupId);
          return res.data;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to create invitation");
          return null;
        }
      },

      revokeGroupInvitation: async (groupId, invitationId) => {
        try {
          await axiosInstance.delete(`/groups/${groupId}/invitations/${invitationId}`);
          set((state) => ({
            groupInvitations: state.groupInvitations.filter(
              (inv) => String(inv._id) !== String(invitationId),
            ),
          }));
          toast.success("Invitation revoked");
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to revoke invitation");
          return false;
        }
      },

      getJoinRequests: async (groupId) => {
        try {
          const res = await axiosInstance.get(`/groups/${groupId}/join-requests`);
          set({ groupJoinRequests: res.data?.requests || [] });
        } catch {
          set({ groupJoinRequests: [] });
        }
      },

      reviewJoinRequest: async (groupId, requestId, action) => {
        try {
          await axiosInstance.patch(`/groups/${groupId}/join-requests/${requestId}`, { action });
          set((state) => ({
            groupJoinRequests: state.groupJoinRequests.filter(
              (r) => String(r._id) !== String(requestId),
            ),
          }));
          toast.success(action === "APPROVE" ? "Request approved" : "Request rejected");
          if (action === "APPROVE") {
            get().getConversations();
          }
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to review request");
          return false;
        }
      },

      subscribeToGroupEvents: () => {
        const socket = useAuthStore.getState().socket;
        if (!socket) return;

        const groupEvents = [
          "group:created",
          "group:updated",
          "group:member-added",
          "group:member-removed",
          "group:member-role-updated",
          "group:member-left",
          "group:ownership-transferred",
          "group:invitation-created",
          "group:join-request-created",
          "group:join-request-updated",
          "conversation:deleted",
        ];
        groupEvents.forEach((ev) => socket.off(ev));

        const upsertGroup = (group) => {
          if (!group?._id) return;
          set((state) => {
            if (group.isActive === false) {
              return {
                conversations: state.conversations.filter(
                  (c) => String(c._id) !== String(group._id),
                ),
                activeConversationId:
                  String(state.activeConversationId) === String(group._id)
                    ? null
                    : state.activeConversationId,
                isGroupInfoOpen: false,
              };
            }
            const exists = state.conversations.some((c) => String(c._id) === String(group._id));
            return {
              conversations: exists
                ? state.conversations.map((c) =>
                    String(c._id) === String(group._id) ? { ...c, ...group } : c,
                  )
                : [group, ...state.conversations],
            };
          });
        };

        socket.on("group:created", upsertGroup);
        socket.on("group:updated", upsertGroup);
        socket.on("group:member-added", (payload) => upsertGroup(payload?.group));
        socket.on("group:member-role-updated", (payload) => upsertGroup(payload?.group));
        socket.on("group:ownership-transferred", (payload) => upsertGroup(payload?.group));

        socket.on("group:member-removed", (payload) => {
          const authUserId = useAuthStore.getState().authUser?._id;
          if (authUserId && String(payload?.removedUserId) === String(authUserId)) {
            set((state) => ({
              conversations: state.conversations.filter(
                (c) => String(c._id) !== String(payload.groupId),
              ),
              activeConversationId:
                String(state.activeConversationId) === String(payload.groupId)
                  ? null
                  : state.activeConversationId,
              isGroupInfoOpen: false,
            }));
            return;
          }
          upsertGroup(payload?.group);
        });

        socket.on("group:member-left", (payload) => {
          const authUserId = useAuthStore.getState().authUser?._id;
          if (authUserId && String(payload?.userId) === String(authUserId)) {
            set((state) => ({
              conversations: state.conversations.filter(
                (c) => String(c._id) !== String(payload.groupId),
              ),
              activeConversationId:
                String(state.activeConversationId) === String(payload.groupId)
                  ? null
                  : state.activeConversationId,
              isGroupInfoOpen: false,
            }));
            return;
          }
          upsertGroup(payload?.group);
        });

        socket.on("group:invitation-created", (payload) => {
          if (String(get().activeConversationId) !== String(payload?.groupId)) return;
          get().getGroupInvitations(payload.groupId);
        });

        socket.on("group:join-request-created", (payload) => {
          if (String(get().activeConversationId) !== String(payload?.groupId)) return;
          set((state) => {
            const exists = state.groupJoinRequests.some(
              (r) => String(r._id) === String(payload.request?._id),
            );
            return exists
              ? state
              : { groupJoinRequests: [payload.request, ...state.groupJoinRequests] };
          });
        });

        socket.on("group:join-request-updated", (payload) => {
          if (String(get().activeConversationId) !== String(payload?.groupId)) return;
          set((state) => ({
            groupJoinRequests: state.groupJoinRequests.filter(
              (r) => String(r._id) !== String(payload.requestId),
            ),
          }));
        });

        socket.on("conversation:deleted", (payload) => {
          const deletedId = payload?.conversationId;
          if (!deletedId) return;
          set((state) => {
            const isCurrent = String(state.activeConversationId) === String(deletedId);
            return {
              conversations: state.conversations.filter(
                (c) => String(c._id) !== String(deletedId),
              ),
              activeConversationId: isCurrent ? null : state.activeConversationId,
              messages: isCurrent ? [] : state.messages,
            };
          });
        });
      },

      unsubscribeFromGroupEvents: () => {
        const socket = useAuthStore.getState().socket;
        if (!socket) return;
        [
          "group:created",
          "group:updated",
          "group:member-added",
          "group:member-removed",
          "group:member-role-updated",
          "group:member-left",
          "group:ownership-transferred",
          "group:invitation-created",
          "group:join-request-created",
          "group:join-request-updated",
          "conversation:deleted",
        ].forEach((ev) => socket.off(ev));
      },

      sendTextMessage: async (conversationId) => {
        const { editingMessage, composerText } = get();
        const messageText = composerText.trim();
        if (!conversationId || !messageText) return false;

        if (editingMessage?.id) {
          return get().editMessage(conversationId, editingMessage.id, messageText);
        }

        return get().sendMessage({ text: messageText });
      },

      sendMediaMessage: async ({
        conversationId,
        file,
        audioDuration = null,
        onUploadProgress = null,
      }) => {
        if (!conversationId || !file) return false;

        const formData = new FormData();
        formData.append("media", file);
        if (typeof audioDuration === "number" && Number.isFinite(audioDuration)) {
          formData.append("audioDuration", String(Math.max(0, Math.round(audioDuration))));
        }

        set({ isSendingMedia: true });
        try {
          return await get().sendMessage(formData, {
            onUploadProgress,
            previewFileName: file.name,
            previewFileSize: file.size,
          });
        } finally {
          set({ isSendingMedia: false });
        }
      },
    }));
