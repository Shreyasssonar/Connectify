import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useGuestMeetingStore } from "../src/store/useGuestMeetingStore.js";

test("Phase 7: useGuestMeetingStore socket lifecycle & admission states", () => {
  const mockSocket = new EventEmitter();
  mockSocket.connected = true;
  mockSocket.disconnect = () => {
    mockSocket.connected = false;
  };

  useGuestMeetingStore.setState({
    guestToken: "gt-1",
    guest: { guestId: "g-1", displayName: "Guest", status: "WAITING", permissions: { canChat: true } },
    meeting: { _id: "m-1", title: "Demo" },
    terminalReason: "",
    socket: null,
  });

  useGuestMeetingStore.getState().connectGuestSocket("gt-1", () => mockSocket);

  // Admitted updates status & permissions
  mockSocket.emit("guest:admitted", {
    permissions: { canChat: false, canUseMicrophone: true, canUseCamera: true, canShareScreen: false },
  });
  assert.equal(useGuestMeetingStore.getState().guest.status, "ADMITTED");
  assert.equal(useGuestMeetingStore.getState().guest.permissions.canChat, false);

  // Permission update
  mockSocket.emit("guest:permission-updated", {
    permissions: { canChat: true, canUseMicrophone: false, canUseCamera: false, canShareScreen: false },
  });
  assert.equal(useGuestMeetingStore.getState().guest.permissions.canChat, true);
  assert.equal(useGuestMeetingStore.getState().guest.permissions.canUseMicrophone, false);

  // Blocked clears token & sets terminalReason
  mockSocket.emit("guest:blocked");
  assert.equal(useGuestMeetingStore.getState().guestToken, "");
  assert.equal(useGuestMeetingStore.getState().terminalReason, "BLOCKED");
});
