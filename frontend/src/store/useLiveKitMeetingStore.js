import { create } from "zustand";
import { axiosInstance } from "../lib/axios.js";

export const useLiveKitMeetingStore = create((set, get) => ({
  livekitToken: "",
  livekitUrl: import.meta.env?.VITE_LIVEKIT_URL || "",
  roomName: "",
  identity: "",
  permissions: {
    canUseMicrophone: true,
    canUseCamera: true,
    canChat: true,
  },
  isFetchingToken: false,
  tokenError: "",
  isLeaveConfirmOpen: false,

  setLeaveConfirmOpen: (open) =>
    set((state) => ({
      isLeaveConfirmOpen: typeof open === "boolean" ? open : !state.isLeaveConfirmOpen,
    })),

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

  resetLiveKitSession: () =>
    set({
      livekitToken: "",
      roomName: "",
      identity: "",
      isFetchingToken: false,
      tokenError: "",
      isLeaveConfirmOpen: false,
    }),
}));
