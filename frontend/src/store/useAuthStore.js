import { create } from "zustand";
import { axiosInstance } from "../lib/axios.js";
import { io } from "socket.io-client";

const BASE_URL = import.meta.env?.MODE === "development" ? "http://localhost:3000" : "/";

function normalizeOnlineUsers(userIds) {
  if (!Array.isArray(userIds)) return [];
  return [...new Set(userIds.map((id) => String(id)))];
}

function addOnlineUser(onlineUsers, userId) {
  if (!userId) return onlineUsers;
  const normalizedId = String(userId);
  return onlineUsers.includes(normalizedId) ? onlineUsers : [...onlineUsers, normalizedId];
}

function removeOnlineUser(onlineUsers, userId) {
  if (!userId) return onlineUsers;
  const normalizedId = String(userId);
  return onlineUsers.filter((id) => id !== normalizedId);
}

export const useAuthStore = create((set, get) => ({
  authUser: null,
  isCheckingAuth: true,
  onlineUsers: [],
  socket: null,
  socketUserId: null,
  socketSessionId: null,
  socketError: null,
  getTokenFn: null,
  forceTokenRefresh: false,

  checkAuth: async (getToken, sessionId = null) => {
    set({ isCheckingAuth: true, getTokenFn: getToken || null });

    try {
      const res = await axiosInstance.get("/auth/check");
      set({ authUser: res.data });

      get().connectSocket(res.data, getToken, sessionId);
    } catch (error) {
      console.error("Error in checkAuth:", error);
      get().disconnectSocket();
      set({ authUser: null, onlineUsers: [] });
    } finally {
      set({ isCheckingAuth: false });
    }
  },

  clearAuth: () => {
    get().disconnectSocket();
    set({
      authUser: null,
      isCheckingAuth: false,
      onlineUsers: [],
      socketError: null,
      getTokenFn: null,
      forceTokenRefresh: false,
    });
  },

  connectSocket: (user, getToken, sessionId = null, ioFactory = io) => {
    const tokenProvider = getToken || get().getTokenFn;
    if (!user || typeof tokenProvider !== "function") return;

    const existingSocket = get().socket;
    const sameUser = get().socketUserId === String(user._id);
    const sameSession = get().socketSessionId === sessionId;

    // Prevent duplicate socket connections for the same authenticated user & session
    if (existingSocket && sameUser && sameSession && (existingSocket.connected || existingSocket.active)) {
      set({ getTokenFn: tokenProvider });
      return;
    }

    if (existingSocket) {
      get().disconnectSocket();
    }

    set({ getTokenFn: tokenProvider, forceTokenRefresh: false, socketError: null });

    const socket = ioFactory(BASE_URL, {
      auth: async (cb) => {
        try {
          const latestGetToken = get().getTokenFn || tokenProvider;
          const shouldSkipCache = get().forceTokenRefresh;
          const token = await latestGetToken(shouldSkipCache ? { skipCache: true } : undefined);
          cb({ token: token || "" });
        } catch {
          cb({ token: "" });
        }
      },
    });

    socket.on("connect", () => {
      set({ forceTokenRefresh: false, socketError: null });
    });

    socket.on("presence:initial", (payload) => {
      set({ onlineUsers: normalizeOnlineUsers(payload?.onlineUsers) });
    });

    socket.on("presence:user-online", (payload) => {
      set((state) => ({
        onlineUsers: addOnlineUser(state.onlineUsers, payload?.userId),
      }));
    });

    socket.on("presence:user-offline", (payload) => {
      set((state) => ({
        onlineUsers: removeOnlineUser(state.onlineUsers, payload?.userId),
      }));
    });

    socket.on("connect_error", (error) => {
      const message = error?.message || "Socket connection failed";
      const isAuthError = message.startsWith("Authentication error:");

      set({
        socketError: message,
        forceTokenRefresh: isAuthError ? true : get().forceTokenRefresh,
      });

      if (!get().authUser) {
        get().disconnectSocket();
      }
    });

    set({
      socket,
      socketUserId: String(user._id),
      socketSessionId: sessionId,
    });
  },

  disconnectSocket: () => {
    const socket = get().socket;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    set({
      socket: null,
      socketUserId: null,
      socketSessionId: null,
    });
  },
}));
