import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useAuthStore } from "../src/store/useAuthStore.js";
import { useChatStore } from "../src/store/useChatStore.js";

test("useChatStore Phase 4 real-time group synchronization", () => {
  const mockSocket = new EventEmitter();
  mockSocket.connected = true;
  mockSocket.off = (ev, fn) =>
    fn ? mockSocket.removeListener(ev, fn) : mockSocket.removeAllListeners(ev);

  useAuthStore.setState({ authUser: { _id: "user-1" }, socket: mockSocket });
  useChatStore.setState({
    conversations: [],
    activeConversationId: null,
    groupJoinRequests: [],
    isGroupInfoOpen: false,
  });

  useChatStore.getState().subscribeToGroupEvents();

  // group:created adds group to conversations
  mockSocket.emit("group:created", {
    _id: "grp-1",
    type: "GROUP",
    name: "Design",
    members: [{ _id: "user-1", role: "OWNER" }],
  });
  assert.equal(useChatStore.getState().conversations.length, 1);

  // group:updated updates name
  mockSocket.emit("group:updated", {
    _id: "grp-1",
    name: "Product Design",
  });
  assert.equal(useChatStore.getState().conversations[0].name, "Product Design");

  // group:join-request-created adds pending request when group is active
  useChatStore.setState({ activeConversationId: "grp-1" });
  mockSocket.emit("group:join-request-created", {
    groupId: "grp-1",
    request: { _id: "req-1", userId: { _id: "user-3", fullName: "Sam" } },
  });
  assert.equal(useChatStore.getState().groupJoinRequests.length, 1);

  // group:member-removed removes group from list if current user was removed
  mockSocket.emit("group:member-removed", {
    groupId: "grp-1",
    removedUserId: "user-1",
  });
  assert.equal(useChatStore.getState().conversations.length, 0);
  assert.equal(useChatStore.getState().activeConversationId, null);

  useChatStore.getState().unsubscribeFromGroupEvents();
});
