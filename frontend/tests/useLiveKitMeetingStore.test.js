import test from "node:test";
import assert from "node:assert/strict";
import { useLiveKitMeetingStore } from "../src/store/useLiveKitMeetingStore.js";

test("Phase 8: useLiveKitMeetingStore state & cleanup", () => {
  useLiveKitMeetingStore.setState({
    livekitToken: "lk-jwt-abc",
    livekitUrl: "wss://demo.livekit.cloud",
    roomName: "lk-room-1",
    identity: "user:u1",
    permissions: { canUseMicrophone: true, canUseCamera: true, canChat: true },
    isLeaveConfirmOpen: false,
  });

  useLiveKitMeetingStore.getState().setPermissions({ canUseMicrophone: false });
  assert.equal(useLiveKitMeetingStore.getState().permissions.canUseMicrophone, false);
  assert.equal(useLiveKitMeetingStore.getState().permissions.canUseCamera, true);

  useLiveKitMeetingStore.getState().setLeaveConfirmOpen(true);
  assert.equal(useLiveKitMeetingStore.getState().isLeaveConfirmOpen, true);

  useLiveKitMeetingStore.getState().resetLiveKitSession();
  assert.equal(useLiveKitMeetingStore.getState().livekitToken, "");
  assert.equal(useLiveKitMeetingStore.getState().roomName, "");
  assert.equal(useLiveKitMeetingStore.getState().isLeaveConfirmOpen, false);
});
