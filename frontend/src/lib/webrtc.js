import { axiosInstance } from "./axios.js";

const DEFAULT_STUN_URL =
  import.meta.env?.VITE_STUN_SERVER_URL || "stun:stun.l.google.com:19302";

export function getFallbackIceServers() {
  const servers = [{ urls: DEFAULT_STUN_URL }];
  const turnUrl = import.meta.env?.VITE_TURN_SERVER_URL;
  const turnUsername = import.meta.env?.VITE_TURN_USERNAME;
  const turnCredential = import.meta.env?.VITE_TURN_CREDENTIAL;

  if (turnUrl && turnUsername && turnCredential) {
    servers.push({
      urls: turnUrl,
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return servers;
}

export async function fetchIceServers() {
  try {
    const res = await axiosInstance.get("/calls/ice-servers");
    if (Array.isArray(res.data?.iceServers) && res.data.iceServers.length > 0) {
      return res.data.iceServers;
    }
  } catch {
    // Fall back to public STUN / configured dev ICE servers
  }
  return getFallbackIceServers();
}

export function mapMediaError(error) {
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Microphone or camera permission was denied. Please allow access in your browser settings.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone or camera device was found.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Your microphone or camera is already in use by another application.";
  }
  return error?.message || "Failed to access media devices.";
}

export function createWebRTCManager({
  onIceCandidate,
  onRemoteStream,
  onConnectionStateChange,
  onIceConnectionStateChange,
  peerConnectionFactory = (config) => new RTCPeerConnection(config),
} = {}) {
  let peerConnection = null;
  let localStream = null;
  let remoteStream = null;
  let currentFacingMode = "user";
  let pendingIceCandidates = [];

  async function acquireLocalMedia({ callType = "AUDIO", facingMode = "user" } = {}) {
    if (!navigator?.mediaDevices?.getUserMedia) {
      throw new Error("WebRTC media devices are not supported in this browser.");
    }

    currentFacingMode = facingMode;
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callType === "VIDEO" ? { facingMode } : false,
      });
      return localStream;
    } catch (error) {
      throw new Error(mapMediaError(error), { cause: error });
    }
  }

  function createPeerConnection(iceServers) {
    if (peerConnection) {
      peerConnection.close();
    }

    pendingIceCandidates = [];
    peerConnection = peerConnectionFactory({ iceServers });

    if (localStream) {
      for (const track of localStream.getTracks()) {
        peerConnection.addTrack(track, localStream);
      }
    }

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        onIceCandidate?.(event.candidate);
      }
    };

    peerConnection.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        remoteStream = event.streams[0];
      } else {
        if (!remoteStream) {
          remoteStream = new MediaStream();
        }
        remoteStream.addTrack(event.track);
      }
      onRemoteStream?.(remoteStream);
    };

    peerConnection.onconnectionstatechange = () => {
      onConnectionStateChange?.(peerConnection?.connectionState || "closed");
    };

    peerConnection.oniceconnectionstatechange = () => {
      const state = peerConnection?.iceConnectionState || "closed";
      if (state === "disconnected" && typeof peerConnection?.restartIce === "function") {
        peerConnection.restartIce();
      }
      onIceConnectionStateChange?.(state);
    };

    return peerConnection;
  }

  async function flushPendingCandidates() {
    if (!peerConnection?.remoteDescription) return;
    const queued = [...pendingIceCandidates];
    pendingIceCandidates = [];
    for (const candidate of queued) {
      try {
        await peerConnection.addIceCandidate(candidate);
      } catch {
        // Ignore stale candidates after close
      }
    }
  }

  async function createOffer() {
    if (!peerConnection) throw new Error("Peer connection not initialized");
    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    return offer;
  }

  async function handleOffer(offer) {
    if (!peerConnection) throw new Error("Peer connection not initialized");
    await peerConnection.setRemoteDescription(offer);
    await flushPendingCandidates();
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    return answer;
  }

  async function handleAnswer(answer) {
    if (!peerConnection) return;
    await peerConnection.setRemoteDescription(answer);
    await flushPendingCandidates();
  }

  async function addIceCandidate(candidate) {
    if (!candidate) return;
    if (!peerConnection || !peerConnection.remoteDescription) {
      pendingIceCandidates.push(candidate);
      return;
    }
    try {
      await peerConnection.addIceCandidate(candidate);
    } catch {
      // Ignore late candidates
    }
  }

  function toggleAudio(enabled) {
    if (!localStream) return false;
    for (const track of localStream.getAudioTracks()) {
      track.enabled = enabled;
    }
    return enabled;
  }

  function toggleVideo(enabled) {
    if (!localStream) return false;
    for (const track of localStream.getVideoTracks()) {
      track.enabled = enabled;
    }
    return enabled;
  }

  async function switchCamera() {
    if (!localStream || !peerConnection) return null;
    const nextFacingMode = currentFacingMode === "user" ? "environment" : "user";
    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: nextFacingMode },
      audio: false,
    });
    const newVideoTrack = newStream.getVideoTracks()[0];
    if (!newVideoTrack) return null;

    const oldVideoTrack = localStream.getVideoTracks()[0];
    const sender = peerConnection.getSenders().find((s) => s.track?.kind === "video");
    if (sender) {
      await sender.replaceTrack(newVideoTrack);
    }

    if (oldVideoTrack) {
      localStream.removeTrack(oldVideoTrack);
      oldVideoTrack.stop();
    }
    localStream.addTrack(newVideoTrack);
    currentFacingMode = nextFacingMode;
    return localStream;
  }

  function cleanup() {
    pendingIceCandidates = [];
    if (localStream) {
      for (const track of localStream.getTracks()) {
        track.stop();
      }
      localStream = null;
    }
    remoteStream = null;
    if (peerConnection) {
      peerConnection.onicecandidate = null;
      peerConnection.ontrack = null;
      peerConnection.onconnectionstatechange = null;
      peerConnection.oniceconnectionstatechange = null;
      peerConnection.close();
      peerConnection = null;
    }
  }

  return {
    acquireLocalMedia,
    createPeerConnection,
    createOffer,
    handleOffer,
    handleAnswer,
    addIceCandidate,
    toggleAudio,
    toggleVideo,
    switchCamera,
    cleanup,
    getLocalStream: () => localStream,
    getRemoteStream: () => remoteStream,
    getPeerConnection: () => peerConnection,
  };
}
