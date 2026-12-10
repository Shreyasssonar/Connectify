import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios.js";
import { createWebRTCManager, fetchIceServers } from "../lib/webrtc.js";
import { callSound } from "../lib/callSound.js";
import { useAuthStore } from "./useAuthStore.js";

let webrtcManager = null;
let durationInterval = null;

function stopDurationTimer() {
  if (durationInterval) {
    clearInterval(durationInterval);
    durationInterval = null;
  }
}

export const useCallStore = create((set, get) => ({
  callState: "IDLE", // IDLE | OUTGOING | INCOMING | CONNECTED
  activeCall: null, // { callId, conversationId, callType, peer, isCaller }
  localStream: null,
  remoteStream: null,
  isMuted: false,
  isCameraOff: false,
  remoteMediaState: { audioEnabled: true, videoEnabled: true },
  connectionStatus: "idle", // idle | connecting | connected | reconnecting | failed
  callDuration: 0,
  callError: "",
  callHistory: [],
  isHistoryLoading: false,
  isHistoryOpen: false,

  setHistoryOpen: (open) =>
    set((state) => ({
      isHistoryOpen: typeof open === "boolean" ? open : !state.isHistoryOpen,
    })),

  fetchCallHistory: async (conversationId = "") => {
    set({ isHistoryLoading: true });
    try {
      const params = new URLSearchParams({ limit: "30" });
      if (conversationId) params.set("conversationId", conversationId);
      const res = await axiosInstance.get(`/calls/history?${params.toString()}`);
      set({ callHistory: res.data?.calls || [] });
    } catch {
      // Non-fatal
    } finally {
      set({ isHistoryLoading: false });
    }
  },

  resetCallResources: () => {
    callSound.stopIncomingCallRing();
    stopDurationTimer();
    if (webrtcManager) {
      webrtcManager.cleanup();
      webrtcManager = null;
    }
    set({
      callState: "IDLE",
      activeCall: null,
      localStream: null,
      remoteStream: null,
      isMuted: false,
      isCameraOff: false,
      remoteMediaState: { audioEnabled: true, videoEnabled: true },
      connectionStatus: "idle",
      callDuration: 0,
      callError: "",
    });
  },

  initiateCall: async ({ conversationId, callType, peer }) => {
    const socket = useAuthStore.getState().socket;
    if (!socket?.connected) {
      toast.error("Not connected to server");
      return;
    }
    if (get().callState !== "IDLE") {
      toast.error("You are already in a call");
      return;
    }

    try {
      webrtcManager = createWebRTCManager({
        onIceCandidate: (candidate) => {
          const callId = get().activeCall?.callId;
          if (callId) {
            socket.emit("call:ice-candidate", { callId, candidate });
          }
        },
        onRemoteStream: (stream) => set({ remoteStream: stream }),
        onConnectionStateChange: (state) => {
          if (state === "connected") {
            set({ connectionStatus: "connected" });
          } else if (state === "connecting") {
            set({ connectionStatus: "connecting" });
          } else if (state === "disconnected") {
            set({ connectionStatus: "reconnecting" });
          } else if (state === "failed") {
            set({ connectionStatus: "failed", callError: "Connection failed" });
            get().endCall();
          }
        },
      });

      const localStream = await webrtcManager.acquireLocalMedia({ callType });
      set({
        callState: "OUTGOING",
        activeCall: { callId: null, conversationId, callType, peer, isCaller: true },
        localStream,
        connectionStatus: "connecting",
        callError: "",
      });

      socket.emit("call:initiate", { conversationId, callType });
    } catch (error) {
      get().resetCallResources();
      toast.error(error?.message || "Unable to start call");
    }
  },

  acceptIncomingCall: async () => {
    const socket = useAuthStore.getState().socket;
    const activeCall = get().activeCall;
    if (!socket?.connected || !activeCall?.callId) return;

    try {
      webrtcManager = createWebRTCManager({
        onIceCandidate: (candidate) => {
          socket.emit("call:ice-candidate", { callId: activeCall.callId, candidate });
        },
        onRemoteStream: (stream) => set({ remoteStream: stream }),
        onConnectionStateChange: (state) => {
          if (state === "connected") {
            set({ connectionStatus: "connected" });
          } else if (state === "disconnected") {
            set({ connectionStatus: "reconnecting" });
          } else if (state === "failed") {
            set({ connectionStatus: "failed", callError: "Connection failed" });
            get().endCall();
          }
        },
      });

      const localStream = await webrtcManager.acquireLocalMedia({ callType: activeCall.callType });
      const iceServers = await fetchIceServers();
      webrtcManager.createPeerConnection(iceServers);

      set({
        localStream,
        connectionStatus: "connecting",
        callError: "",
      });

      socket.emit("call:accept", { callId: activeCall.callId });
    } catch (error) {
      toast.error(error?.message || "Failed to access media devices");
      socket.emit("call:reject", { callId: activeCall.callId });
      get().resetCallResources();
    }
  },

  rejectIncomingCall: () => {
    const socket = useAuthStore.getState().socket;
    const callId = get().activeCall?.callId;
    if (socket?.connected && callId) {
      socket.emit("call:reject", { callId });
    }
    get().resetCallResources();
  },

  cancelOutgoingCall: () => {
    const socket = useAuthStore.getState().socket;
    const callId = get().activeCall?.callId;
    if (socket?.connected && callId) {
      socket.emit("call:cancel", { callId });
    }
    get().resetCallResources();
  },

  endCall: () => {
    const socket = useAuthStore.getState().socket;
    const callId = get().activeCall?.callId;
    if (socket?.connected && callId) {
      socket.emit("call:end", { callId });
    }
    get().resetCallResources();
  },

  toggleMute: () => {
    if (!webrtcManager) return;
    const nextMuted = !get().isMuted;
    webrtcManager.toggleAudio(!nextMuted);
    set({ isMuted: nextMuted });

    const socket = useAuthStore.getState().socket;
    const callId = get().activeCall?.callId;
    if (socket?.connected && callId) {
      socket.emit("call:media-state", {
        callId,
        mediaState: { audioEnabled: !nextMuted, videoEnabled: !get().isCameraOff },
      });
    }
  },

  toggleCamera: () => {
    if (!webrtcManager) return;
    const nextCameraOff = !get().isCameraOff;
    webrtcManager.toggleVideo(!nextCameraOff);
    set({ isCameraOff: nextCameraOff });

    const socket = useAuthStore.getState().socket;
    const callId = get().activeCall?.callId;
    if (socket?.connected && callId) {
      socket.emit("call:media-state", {
        callId,
        mediaState: { audioEnabled: !get().isMuted, videoEnabled: !nextCameraOff },
      });
    }
  },

  switchCamera: async () => {
    if (!webrtcManager) return;
    try {
      const updatedStream = await webrtcManager.switchCamera();
      if (updatedStream) {
        set({ localStream: updatedStream });
      }
    } catch {
      toast.error("Unable to switch camera");
    }
  },

  subscribeToCallEvents: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    const events = [
      "call:ringing",
      "call:incoming",
      "call:accepted",
      "call:rejected",
      "call:cancelled",
      "call:ended",
      "call:busy",
      "call:missed",
      "call:failed",
      "call:offer",
      "call:answer",
      "call:ice-candidate",
      "call:media-state-updated",
    ];
    events.forEach((ev) => socket.off(ev));

    const startTimer = () => {
      stopDurationTimer();
      set({ callDuration: 0 });
      durationInterval = setInterval(() => {
        set((state) => ({ callDuration: state.callDuration + 1 }));
      }, 1000);
    };

    socket.on("call:ringing", (payload) => {
      set((state) => ({
        callState: "OUTGOING",
        activeCall: state.activeCall
          ? { ...state.activeCall, callId: payload.callId }
          : {
              callId: payload.callId,
              conversationId: payload.conversationId,
              callType: payload.callType,
              peer: payload.recipient,
              isCaller: true,
            },
      }));
    });

    socket.on("call:incoming", (payload) => {
      if (get().callState !== "IDLE") return;
      callSound.startIncomingCallRing();
      set({
        callState: "INCOMING",
        activeCall: {
          callId: payload.callId,
          conversationId: payload.conversationId,
          callType: payload.callType,
          peer: payload.caller,
          isCaller: false,
        },
        callError: "",
      });
    });

    socket.on("call:accepted", async (payload) => {
      if (payload?.acceptedElsewhere) {
        if (get().callState === "INCOMING" && get().activeCall?.callId === payload.callId) {
          get().resetCallResources();
          toast("Call answered on another device");
        }
        return;
      }

      const activeCall = get().activeCall;
      if (!activeCall || activeCall.callId !== payload.callId) return;

      callSound.stopIncomingCallRing();
      set({ callState: "CONNECTED" });
      startTimer();

      if (activeCall.isCaller && webrtcManager) {
        try {
          const iceServers = await fetchIceServers();
          webrtcManager.createPeerConnection(iceServers);
          const offer = await webrtcManager.createOffer();
          socket.emit("call:offer", { callId: activeCall.callId, offer });
        } catch {
          toast.error("Failed to establish media connection");
          get().endCall();
        }
      }
    });

    socket.on("call:offer", async (payload) => {
      const activeCall = get().activeCall;
      if (!activeCall || activeCall.callId !== payload.callId || !webrtcManager) return;
      try {
        const answer = await webrtcManager.handleOffer(payload.offer);
        socket.emit("call:answer", { callId: activeCall.callId, answer });
      } catch {
        get().endCall();
      }
    });

    socket.on("call:answer", async (payload) => {
      const activeCall = get().activeCall;
      if (!activeCall || activeCall.callId !== payload.callId || !webrtcManager) return;
      await webrtcManager.handleAnswer(payload.answer);
    });

    socket.on("call:ice-candidate", async (payload) => {
      const activeCall = get().activeCall;
      if (!activeCall || activeCall.callId !== payload.callId || !webrtcManager) return;
      await webrtcManager.addIceCandidate(payload.candidate);
    });

    socket.on("call:media-state-updated", (payload) => {
      const activeCall = get().activeCall;
      if (!activeCall || activeCall.callId !== payload.callId) return;
      if (payload.mediaState) {
        set({ remoteMediaState: payload.mediaState });
      }
    });

    socket.on("call:rejected", () => {
      get().resetCallResources();
      toast("Call declined");
    });

    socket.on("call:cancelled", () => {
      get().resetCallResources();
      toast("Call cancelled");
    });

    socket.on("call:busy", (payload) => {
      get().resetCallResources();
      toast.error(payload?.reason || "User is busy on another call");
    });

    socket.on("call:missed", (payload) => {
      get().resetCallResources();
      toast(payload?.reason || "Missed call");
    });

    socket.on("call:ended", () => {
      get().resetCallResources();
      toast("Call ended");
    });

    socket.on("call:failed", (payload) => {
      get().resetCallResources();
      toast.error(payload?.reason || "Call failed");
    });
  },

  unsubscribeFromCallEvents: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;
    [
      "call:ringing",
      "call:incoming",
      "call:accepted",
      "call:rejected",
      "call:cancelled",
      "call:ended",
      "call:busy",
      "call:missed",
      "call:failed",
      "call:offer",
      "call:answer",
      "call:ice-candidate",
      "call:media-state-updated",
    ].forEach((ev) => socket.off(ev));
  },
}));
