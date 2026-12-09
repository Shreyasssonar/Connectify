import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useLiveKitMeetingStore } from "../src/store/useLiveKitMeetingStore.js";

test("Phase 9: useLiveKitMeetingStore real-time screen share, chat, lock & moderation events", () => {
  const mockSocket = new EventEmitter();
  mockSocket.off = (ev, fn) =>
    fn ? mockSocket.removeListener(ev, fn) : mockSocket.removeAllListeners(ev);

  useLiveKitMeetingStore.getState().resetLiveKitSession();
  let forcedReason = null;

  useLiveKitMeetingStore.getState().subscribeToRoomEvents(mockSocket, {
    meetingId: "m-1",
    onForceDisconnect: (reason) => {
      forcedReason = reason;
    },
  });

  // Screen share start & stop
  mockSocket.emit("meeting:screen-share-started", {
    meetingId: "m-1",
    identity: "user:u1",
    displayName: "Alice",
  });
  assert.equal(useLiveKitMeetingStore.getState().activeScreenShare.displayName, "Alice");

  mockSocket.emit("meeting:screen-share-stopped", { meetingId: "m-1" });
  assert.equal(useLiveKitMeetingStore.getState().activeScreenShare, null);

  // Chat message increments unread when sidebar closed, clears when opened
  mockSocket.emit("meeting:chat-message", {
    _id: "msg-1",
    meetingId: "m-1",
    message: "Hello!",
  });
  assert.equal(useLiveKitMeetingStore.getState().chatMessages.length, 1);
  assert.equal(useLiveKitMeetingStore.getState().unreadChatCount, 1);

  useLiveKitMeetingStore.getState().setActiveSidebar("chat");
  assert.equal(useLiveKitMeetingStore.getState().unreadChatCount, 0);

  // Chat edit & delete
  mockSocket.emit("meeting:chat-message-updated", {
    _id: "msg-1",
    meetingId: "m-1",
    message: "Hello edited!",
  });
  assert.equal(useLiveKitMeetingStore.getState().chatMessages[0].message, "Hello edited!");

  mockSocket.emit("meeting:chat-message-deleted", {
    meetingId: "m-1",
    messageId: "msg-1",
  });
  assert.equal(useLiveKitMeetingStore.getState().chatMessages.length, 0);

  // Lock & unlock
  mockSocket.emit("meeting:locked", { meetingId: "m-1" });
  assert.equal(useLiveKitMeetingStore.getState().isLocked, true);
  mockSocket.emit("meeting:unlocked", { meetingId: "m-1" });
  assert.equal(useLiveKitMeetingStore.getState().isLocked, false);

  // Restrict mic
  mockSocket.emit("meeting:participant-muted", {
    meetingId: "m-1",
    mode: "RESTRICT",
    mediaType: "MICROPHONE",
  });
  assert.equal(useLiveKitMeetingStore.getState().permissions.canUseMicrophone, false);

  // Meeting ended triggers onForceDisconnect
  mockSocket.emit("meeting:ended", { _id: "m-1" });
  assert.equal(forcedReason, "Meeting ended by host");

  useLiveKitMeetingStore.getState().unsubscribeFromRoomEvents(mockSocket);
});
