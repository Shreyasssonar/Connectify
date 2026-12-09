import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios.js";

function authHeaders(isGuest, guestToken) {
  return isGuest && guestToken ? { Authorization: `Bearer ${guestToken}` } : undefined;
}

export const useLiveKitMeetingStore = create((set, get) => ({
  livekitToken: "",
  livekitUrl: import.meta.env?.VITE_LIVEKIT_URL || "",
  roomName: "",
  identity: "",
  permissions: {
    canUseMicrophone: true,
    canUseCamera: true,
    canShareScreen: false,
    canChat: true,
  },
  isFetchingToken: false,
  tokenError: "",
  isLeaveConfirmOpen: false,

  // Phase 9 state
  activeSidebar: null, // null | "chat" | "participants"
  activeScreenShare: null, // { identity, displayName } | null
  chatMessages: [],
  chatPagination: { page: 1, hasMore: false },
  unreadChatCount: 0,
  isLocked: false,
  meetingSettings: {},
  muteRequestNotice: null, // { mediaType, at }

  setLeaveConfirmOpen: (open) =>
    set((state) => ({
      isLeaveConfirmOpen: typeof open === "boolean" ? open : !state.isLeaveConfirmOpen,
    })),

  setActiveSidebar: (tab) =>
    set((state) => {
      const next = state.activeSidebar === tab ? null : tab;
      return {
        activeSidebar: next,
        unreadChatCount: next === "chat" ? 0 : state.unreadChatCount,
      };
    }),

  setPermissions: (permissions) =>
    set((state) => ({
      permissions: { ...state.permissions, ...permissions },
    })),

  fetchUserLiveKitToken: async (meetingId) => {
    if (!meetingId) return null;
    set({ isFetchingToken: true, tokenError: "" });
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/livekit-token`);
      const data = res.data;
      set({
        livekitToken: data.token,
        livekitUrl: data.url || get().livekitUrl,
        roomName: data.roomName,
        identity: data.identity,
        permissions: data.permissions || get().permissions,
      });
      return data;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to connect to meeting room";
      set({ tokenError: msg, livekitToken: "" });
      return null;
    } finally {
      set({ isFetchingToken: false });
    }
  },

  fetchGuestLiveKitToken: async (guestToken) => {
    if (!guestToken) return null;
    set({ isFetchingToken: true, tokenError: "" });
    try {
      const res = await axiosInstance.post(
        "/guest-meetings/session/livekit-token",
        {},
        { headers: { Authorization: `Bearer ${guestToken}` } },
      );
      const data = res.data;
      set({
        livekitToken: data.token,
        livekitUrl: data.url || get().livekitUrl,
        roomName: data.roomName,
        identity: data.identity,
        permissions: data.permissions || get().permissions,
      });
      return data;
    } catch (error) {
      const msg = error.response?.data?.message || "Failed to connect to guest meeting room";
      set({ tokenError: msg, livekitToken: "" });
      return null;
    } finally {
      set({ isFetchingToken: false });
    }
  },

  startScreenShare: async ({ isGuest, meetingId, guestToken }) => {
    try {
      const url = isGuest
        ? "/guest-meetings/session/screen-share/start"
        : `/meetings/${meetingId}/screen-share/start`;
      const res = await axiosInstance.post(url, {}, { headers: authHeaders(isGuest, guestToken) });
      set({ activeScreenShare: res.data?.activeScreenShare || null });
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Screen sharing not permitted");
      return false;
    }
  },

  stopScreenShare: async ({ isGuest, meetingId, guestToken }) => {
    try {
      const url = isGuest
        ? "/guest-meetings/session/screen-share/stop"
        : `/meetings/${meetingId}/screen-share/stop`;
      await axiosInstance.post(url, {}, { headers: authHeaders(isGuest, guestToken) });
      set({ activeScreenShare: null });
    } catch {
      // Non-fatal cleanup
    }
  },

  fetchMeetingChat: async ({ isGuest, meetingId, guestToken, page = 1 }) => {
    try {
      const url = isGuest
        ? `/guest-meetings/session/chat?page=${page}&limit=30`
        : `/meetings/${meetingId}/chat?page=${page}&limit=30`;
      const res = await axiosInstance.get(url, { headers: authHeaders(isGuest, guestToken) });
      const fetched = res.data?.messages || [];
      set((state) => ({
        chatMessages:
          page === 1
            ? fetched
            : [
                ...fetched.filter(
                  (m) => !state.chatMessages.some((cur) => String(cur._id) === String(m._id)),
                ),
                ...state.chatMessages,
              ],
        chatPagination: res.data?.pagination || { page, hasMore: false },
      }));
    } catch {
      // Non-fatal
    }
  },

  sendMeetingChat: async ({ isGuest, meetingId, guestToken, message }) => {
    const trimmed = String(message || "").trim();
    if (!trimmed) return false;
    try {
      const url = isGuest ? "/guest-meetings/session/chat" : `/meetings/${meetingId}/chat`;
      const res = await axiosInstance.post(
        url,
        { message: trimmed },
        { headers: authHeaders(isGuest, guestToken) },
      );
      const created = res.data;
      set((state) => {
        const exists = state.chatMessages.some((m) => String(m._id) === String(created._id));
        return exists ? state : { chatMessages: [...state.chatMessages, created] };
      });
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to send message");
      return false;
    }
  },

  editMeetingChat: async ({ isGuest, meetingId, guestToken, messageId, message }) => {
    try {
      const url = isGuest
        ? `/guest-meetings/session/chat/${messageId}`
        : `/meetings/${meetingId}/chat/${messageId}`;
      const res = await axiosInstance.patch(
        url,
        { message },
        { headers: authHeaders(isGuest, guestToken) },
      );
      set((state) => ({
        chatMessages: state.chatMessages.map((m) =>
          String(m._id) === String(messageId) ? res.data : m,
        ),
      }));
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to edit message");
      return false;
    }
  },

  deleteMeetingChat: async ({ isGuest, meetingId, guestToken, messageId }) => {
    try {
      const url = isGuest
        ? `/guest-meetings/session/chat/${messageId}`
        : `/meetings/${meetingId}/chat/${messageId}`;
      await axiosInstance.delete(url, { headers: authHeaders(isGuest, guestToken) });
      set((state) => ({
        chatMessages: state.chatMessages.filter((m) => String(m._id) !== String(messageId)),
      }));
      return true;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to delete message");
      return false;
    }
  },

  muteParticipant: async (meetingId, participantId, { mode = "REQUEST", mediaType = "MICROPHONE" } = {}) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/participants/${participantId}/mute`, {
        mode,
        mediaType,
      });
      toast.success(mode === "RESTRICT" ? "Participant permission restricted" : "Mute request sent");
    } catch (error) {
      toast.error(error.response?.data?.message || "Moderation failed");
    }
  },

  disconnectParticipant: async (meetingId, participantId) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/participants/${participantId}/disconnect`);
      toast.success("Participant removed from meeting");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to remove participant");
    }
  },

  toggleLockMeeting: async (meetingId, lock) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/${lock ? "lock" : "unlock"}`);
      set({ isLocked: lock });
      toast.success(lock ? "Meeting locked" : "Meeting unlocked");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update lock state");
    }
  },

  updateMeetingSettings: async (meetingId, settings) => {
    try {
      const res = await axiosInstance.patch(`/meetings/${meetingId}/settings`, settings);
      set({ meetingSettings: res.data?.settings || {} });
      toast.success("Meeting settings updated");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update settings");
    }
  },

  admitAllWaitingGuests: async (meetingId) => {
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/guests/admit-all`);
      toast.success(`Admitted ${res.data?.admittedCount || 0} waiting guest(s)`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to admit waiting guests");
    }
  },

  subscribeToRoomEvents: (socket, { meetingId, onForceDisconnect } = {}) => {
    if (!socket) return;
    const events = [
      "meeting:screen-share-started",
      "meeting:screen-share-stopped",
      "meeting:participant-muted",
      "meeting:settings-updated",
      "meeting:locked",
      "meeting:unlocked",
      "meeting:chat-message",
      "meeting:chat-message-updated",
      "meeting:chat-message-deleted",
      "meeting:ended",
      "meeting:cancelled",
      "guest:permission-updated",
    ];
    events.forEach((ev) => socket.off(ev));

    socket.on("meeting:screen-share-started", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      set({ activeScreenShare: payload });
    });

    socket.on("meeting:screen-share-stopped", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      set({ activeScreenShare: null });
    });

    socket.on("meeting:participant-muted", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      if (payload?.mode === "REQUEST") {
        toast("The host is asking you to mute your microphone");
      } else if (payload?.mode === "RESTRICT") {
        set((state) => ({
          permissions: {
            ...state.permissions,
            ...(payload.mediaType === "CAMERA"
              ? { canUseCamera: false }
              : { canUseMicrophone: false }),
          },
          muteRequestNotice: { mediaType: payload.mediaType, at: Date.now() },
        }));
        toast.error(
          `Host disabled your ${payload.mediaType === "CAMERA" ? "camera" : "microphone"}`,
        );
      }
    });

    socket.on("guest:permission-updated", (payload) => {
      if (payload?.permissions) {
        set((state) => ({ permissions: { ...state.permissions, ...payload.permissions } }));
      }
    });

    socket.on("meeting:settings-updated", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      if (payload?.settings) {
        set({ meetingSettings: payload.settings });
      }
    });

    socket.on("meeting:locked", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      set({ isLocked: true });
    });

    socket.on("meeting:unlocked", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      set({ isLocked: false });
    });

    socket.on("meeting:chat-message", (msg) => {
      if (meetingId && String(msg?.meetingId) !== String(meetingId)) return;
      set((state) => {
        const exists = state.chatMessages.some((m) => String(m._id) === String(msg._id));
        if (exists) return state;
        return {
          chatMessages: [...state.chatMessages, msg],
          unreadChatCount:
            state.activeSidebar === "chat" ? 0 : state.unreadChatCount + 1,
        };
      });
    });

    socket.on("meeting:chat-message-updated", (msg) => {
      if (meetingId && String(msg?.meetingId) !== String(meetingId)) return;
      set((state) => ({
        chatMessages: state.chatMessages.map((m) =>
          String(m._id) === String(msg._id) ? msg : m,
        ),
      }));
    });

    socket.on("meeting:chat-message-deleted", (payload) => {
      if (meetingId && String(payload?.meetingId) !== String(meetingId)) return;
      set((state) => ({
        chatMessages: state.chatMessages.filter(
          (m) => String(m._id) !== String(payload.messageId),
        ),
      }));
    });

    socket.on("meeting:ended", (payload) => {
      if (meetingId && String(payload?._id) !== String(meetingId)) return;
      onForceDisconnect?.("Meeting ended by host");
    });

    socket.on("meeting:cancelled", (payload) => {
      if (meetingId && String(payload?._id) !== String(meetingId)) return;
      onForceDisconnect?.("Meeting was cancelled");
    });
  },

  unsubscribeFromRoomEvents: (socket) => {
    if (!socket) return;
    [
      "meeting:screen-share-started",
      "meeting:screen-share-stopped",
      "meeting:participant-muted",
      "meeting:settings-updated",
      "meeting:locked",
      "meeting:unlocked",
      "meeting:chat-message",
      "meeting:chat-message-updated",
      "meeting:chat-message-deleted",
      "meeting:ended",
      "meeting:cancelled",
      "guest:permission-updated",
    ].forEach((ev) => socket.off(ev));
  },

  resetLiveKitSession: () =>
    set({
      livekitToken: "",
      roomName: "",
      identity: "",
      isFetchingToken: false,
      tokenError: "",
      isLeaveConfirmOpen: false,
      activeSidebar: null,
      activeScreenShare: null,
      chatMessages: [],
      unreadChatCount: 0,
    }),
}));
