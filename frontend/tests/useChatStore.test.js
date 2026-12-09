import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useAuthStore } from "../src/store/useAuthStore.js";
import { useChatStore } from "../src/store/useChatStore.js";

test("useChatStore Phase 3 real-time synchronization", async (t) => {
  let mockSocket;

  t.beforeEach(() => {
    mockSocket = new EventEmitter();
    mockSocket.connected = true;
    mockSocket.id = "sock-1";
    mockSocket.off = (ev, fn) =>
      fn ? mockSocket.removeListener(ev, fn) : mockSocket.removeAllListeners(ev);

    useAuthStore.setState({
      authUser: { _id: "user-1" },
      socket: mockSocket,
    });

    useChatStore.setState({
      conversations: [{ _id: "conv-1", type: "DIRECT", members: [] }],
      messages: [
        {
          _id: "msg-1",
          conversationId: "conv-1",
          senderId: "user-1",
          text: "Hello",
          status: "SENT",
          reactions: [],
        },
      ],
      activeConversationId: "conv-1",
      typingUsersByConversation: {},
      pinnedMessages: [],
    });
    // Avoid actual HTTP call from getConversations() during unit test
    useChatStore.setState({ getConversations: async () => {} });
  });

  await t.test("handles message:status, message:reaction, message:updated, message:deleted, and typing events", () => {
    useChatStore.getState().subscribeToMessages("conv-1");

    // Duplicate newMessage is ignored
    mockSocket.emit("newMessage", {
      _id: "msg-1",
      conversationId: "conv-1",
      senderId: "user-1",
      text: "Hello",
    });
    assert.equal(useChatStore.getState().messages.length, 1);

    // Status update
    mockSocket.emit("message:status", {
      conversationId: "conv-1",
      updates: [
        {
          messageId: "msg-1",
          status: "READ",
          readByEntry: { userId: "user-2", readAt: "2026-01-01T00:00:00Z" },
        },
      ],
    });
    assert.equal(useChatStore.getState().messages[0].status, "READ");
    assert.equal(useChatStore.getState().messages[0].readBy.length, 1);

    // Reaction update
    mockSocket.emit("message:reaction", {
      conversationId: "conv-1",
      messageId: "msg-1",
      reactions: [{ userId: "user-2", emoji: "🔥" }],
    });
    assert.equal(useChatStore.getState().messages[0].reactions[0].emoji, "🔥");

    // Edit update
    mockSocket.emit("message:updated", {
      conversationId: "conv-1",
      messageId: "msg-1",
      text: "Hello edited",
      editedAt: "2026-01-01T00:01:00Z",
    });
    assert.equal(useChatStore.getState().messages[0].text, "Hello edited");

    // Typing start & stop
    mockSocket.emit("typing:start", { conversationId: "conv-1", userId: "user-2" });
    assert.deepEqual(useChatStore.getState().typingUsersByConversation["conv-1"], ["user-2"]);
    mockSocket.emit("typing:stop", { conversationId: "conv-1", userId: "user-2" });
    assert.deepEqual(useChatStore.getState().typingUsersByConversation["conv-1"], []);

    // Delete for everyone
    mockSocket.emit("message:deleted", {
      conversationId: "conv-1",
      messageId: "msg-1",
      scope: "everyone",
      deletedAt: "2026-01-01T00:02:00Z",
    });
    assert.ok(useChatStore.getState().messages[0].deletedAt);
    assert.equal(useChatStore.getState().messages[0].text, "");

    useChatStore.getState().unsubscribeFromMessages();
  });
});
