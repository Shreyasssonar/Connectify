import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createWebRTCManager } from "../src/lib/webrtc.js";
import { useAuthStore } from "../src/store/useAuthStore.js";
import { useCallStore } from "../src/store/useCallStore.js";

test("Phase 5: WebRTC Manager (mocked RTCPeerConnection)", async (t) => {
  await t.test("queues early ICE candidates and flushes after setRemoteDescription", async () => {
    const addedCandidates = [];
    const mockPc = {
      remoteDescription: null,
      addTrack() {},
      async createOffer() {
        return { type: "offer", sdp: "sdp-offer" };
      },
      async createAnswer() {
        return { type: "answer", sdp: "sdp-answer" };
      },
      async setLocalDescription(desc) {
        this.localDescription = desc;
      },
      async setRemoteDescription(desc) {
        this.remoteDescription = desc;
      },
      async addIceCandidate(c) {
        addedCandidates.push(c);
      },
      close() {},
    };

    const manager = createWebRTCManager({
      peerConnectionFactory: () => mockPc,
    });

    manager.createPeerConnection([{ urls: "stun:stun.l.google.com:19302" }]);

    // Candidate arrives before remoteDescription -> queued
    await manager.addIceCandidate({ candidate: "cand-1" });
    assert.equal(addedCandidates.length, 0);

    // Offer arrives -> sets remoteDescription and flushes queued candidates
    const answer = await manager.handleOffer({ type: "offer", sdp: "remote-sdp" });
    assert.equal(answer.type, "answer");
    assert.deepEqual(addedCandidates, [{ candidate: "cand-1" }]);

    manager.cleanup();
  });
});

test("Phase 5: useCallStore Socket.IO call lifecycle", () => {
  const mockSocket = new EventEmitter();
  mockSocket.connected = true;
  mockSocket.off = (ev, fn) =>
    fn ? mockSocket.removeListener(ev, fn) : mockSocket.removeAllListeners(ev);

  useAuthStore.setState({ authUser: { _id: "user-1" }, socket: mockSocket });
  useCallStore.getState().resetCallResources();
  useCallStore.getState().subscribeToCallEvents();

  // Incoming call moves store to INCOMING
  mockSocket.emit("call:incoming", {
    callId: "call-1",
    conversationId: "conv-1",
    callType: "VIDEO",
    caller: { _id: "user-2", fullName: "Bob" },
  });
  assert.equal(useCallStore.getState().callState, "INCOMING");
  assert.equal(useCallStore.getState().activeCall.callId, "call-1");

  // Accepted on another device resets local incoming modal
  mockSocket.emit("call:accepted", { callId: "call-1", acceptedElsewhere: true });
  assert.equal(useCallStore.getState().callState, "IDLE");
  assert.equal(useCallStore.getState().activeCall, null);

  useCallStore.getState().unsubscribeFromCallEvents();
});
