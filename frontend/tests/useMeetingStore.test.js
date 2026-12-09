import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useAuthStore } from "../src/store/useAuthStore.js";
import { useMeetingStore } from "../src/store/useMeetingStore.js";

test("Phase 6: useMeetingStore Socket.IO synchronization", () => {
  const mockSocket = new EventEmitter();
  mockSocket.connected = true;
  mockSocket.off = (ev, fn) =>
    fn ? mockSocket.removeListener(ev, fn) : mockSocket.removeAllListeners(ev);

  useAuthStore.setState({ authUser: { _id: "user-1" }, socket: mockSocket });
  useMeetingStore.setState({ meetings: [], activeMeeting: null });
  useMeetingStore.getState().subscribeToMeetingEvents();

  mockSocket.emit("meeting:created", { _id: "m-1", title: "Planning", status: "SCHEDULED" });
  assert.equal(useMeetingStore.getState().meetings.length, 1);

  mockSocket.emit("meeting:ended", { _id: "m-1", title: "Planning", status: "ENDED" });
  assert.equal(useMeetingStore.getState().meetings[0].status, "ENDED");

  mockSocket.emit("meeting:participant-removed", { meetingId: "m-1", removedUserId: "user-1" });
  assert.equal(useMeetingStore.getState().meetings.length, 0);

  useMeetingStore.getState().unsubscribeFromMeetingEvents();
});
