import { create } from "zustand";
import { io } from "socket.io-client";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios.js";

const BASE_URL = import.meta.env?.MODE === "development" ? "http://localhost:3000" : "/";

function getStoredGuestToken(tokenKey) {
  try {
    return sessionStorage.getItem(`guest_token:${tokenKey}`) || "";
  } catch {
    return "";
  }
}

function storeGuestToken(tokenKey, guestToken) {
  try {
    if (guestToken) sessionStorage.setItem(`guest_token:${tokenKey}`, guestToken);
    else sessionStorage.removeItem(`guest_token:${tokenKey}`);
  } catch {
    // Ignore storage errors in non-browser test environments
  }
}

export const useGuestMeetingStore = create((set, get) => ({
  invitationPreview: null,
  guestToken: "",
  guest: null,
  meeting: null,
  participants: [],
  socket: null,
  isLoading: false,
  isJoining: false,
  error: "",
  terminalReason: "", // DENIED | REMOVED | BLOCKED | EXPIRED

  validateInvitation: async (inviteToken) => {
    set({ isLoading: true, error: "", invitationPreview: null });
    try {
      const res = await axiosInstance.get(`/guest-meetings/invitations/${inviteToken}`);
      set({ invitationPreview: res.data });
      return res.data;
    } catch (error) {
      const msg = error.response?.data?.message || "Invalid or expired guest invitation";
      set({ error: msg });
      return null;
    } finally {
      set({ isLoading: false });
    }
  },

  resumeOrFetchSession: async (inviteToken) => {
    const token = get().guestToken || getStoredGuestToken(inviteToken);
    if (!token) return false;

    try {
      const res = await axiosInstance.get("/guest-meetings/session", {
        headers: { Authorization: `Bearer ${token}` },
      });
      set({
        guestToken: token,
        guest: res.data.guest,
        meeting: res.data.meeting,
        terminalReason: "",
      });
      get().connectGuestSocket(token);
      if (res.data.guest?.status === "ADMITTED" || res.data.guest?.status === "JOINED") {
        get().fetchParticipants();
      }
      return true;
    } catch {
      storeGuestToken(inviteToken, "");
      set({ guestToken: "", guest: null });
      return false;
    }
  },

  joinAsGuest: async (inviteToken, { displayName, email }) => {
    set({ isJoining: true, error: "", terminalReason: "" });
    try {
      const res = await axiosInstance.post(`/guest-meetings/${inviteToken}/join`, {
        displayName,
        email,
      });
      const { guestToken, guest, meeting } = res.data;
      storeGuestToken(inviteToken, guestToken);
      set({ guestToken, guest, meeting });
      get().connectGuestSocket(guestToken);

      if (guest.status === "ADMITTED") {
        await get().fetchParticipants();
      }
      return res.data;
    } catch (error) {
      const msg = error.response?.data?.message || "Unable to join meeting as guest";
      set({ error: msg });
      toast.error(msg);
      return null;
    } finally {
      set({ isJoining: false });
    }
  },

  fetchParticipants: async () => {
    const token = get().guestToken;
    if (!token) return;
    try {
      const res = await axiosInstance.get("/guest-meetings/session/participants", {
        headers: { Authorization: `Bearer ${token}` },
      });
      set({ participants: res.data?.participants || [] });
    } catch {
      // Waiting guests cannot list participants yet
    }
  },

  leaveMeeting: async (inviteToken = "") => {
    const token = get().guestToken;
    if (token) {
      try {
        await axiosInstance.post(
          "/guest-meetings/session/leave",
          {},
          { headers: { Authorization: `Bearer ${token}` } },
        );
      } catch {
        // Ignore network errors during leave
      }
    }
    if (inviteToken) storeGuestToken(inviteToken, "");
    get().disconnectGuestSocket();
    set({
      guestToken: "",
      guest: null,
      participants: [],
      terminalReason: "",
    });
  },

  connectGuestSocket: (guestToken, ioFactory = io) => {
    if (!guestToken) return;
    const existing = get().socket;
    if (existing) {
      existing.removeAllListeners();
      existing.disconnect();
    }

    const socket = ioFactory(BASE_URL, {
      auth: { guestToken },
    });

    socket.on("guest:admitted", (payload) => {
      set((state) => ({
        guest: state.guest
          ? {
              ...state.guest,
              status: "ADMITTED",
              permissions: payload?.permissions || state.guest.permissions,
            }
          : state.guest,
      }));
      socket.emit("guest:join");
      get().fetchParticipants();
      toast.success("You have been admitted to the meeting");
    });

    socket.on("guest:denied", () => {
      get().disconnectGuestSocket();
      set({ guestToken: "", terminalReason: "DENIED" });
    });

    socket.on("guest:removed", () => {
      get().disconnectGuestSocket();
      set({ guestToken: "", terminalReason: "REMOVED" });
    });

    socket.on("guest:blocked", () => {
      get().disconnectGuestSocket();
      set({ guestToken: "", terminalReason: "BLOCKED" });
    });

    socket.on("guest:expired", () => {
      get().disconnectGuestSocket();
      set({ guestToken: "", terminalReason: "EXPIRED" });
    });

    socket.on("guest:permission-updated", (payload) => {
      if (!payload?.permissions) return;
      set((state) => ({
        guest: state.guest ? { ...state.guest, permissions: payload.permissions } : state.guest,
      }));
    });

    socket.on("guest:participant-joined", () => {
      get().fetchParticipants();
    });

    socket.on("guest:participant-left", () => {
      get().fetchParticipants();
    });

    set({ socket });
  },

  disconnectGuestSocket: () => {
    const socket = get().socket;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    set({ socket: null });
  },
}));
