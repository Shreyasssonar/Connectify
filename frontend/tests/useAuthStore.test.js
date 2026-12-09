import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { useAuthStore } from "../src/store/useAuthStore.js";

class MockSocket extends EventEmitter {
  constructor(url, options) {
    super();
    this.url = url;
    this.options = options;
    this.connected = true;
    this.active = true;
    this.disconnected = false;
  }

  disconnect() {
    this.connected = false;
    this.active = false;
    this.disconnected = true;
  }
}

test("useAuthStore socket lifecycle & presence", async (t) => {
  t.beforeEach(() => {
    useAuthStore.setState({
      authUser: null,
      isCheckingAuth: false,
      onlineUsers: [],
      socket: null,
      socketUserId: null,
      socketSessionId: null,
      socketError: null,
      getTokenFn: null,
      forceTokenRefresh: false,
    });
  });

  await t.test("connectSocket passes Clerk token via auth callback and prevents duplicates", async () => {
    let createdCount = 0;
    let lastSocket = null;
    const mockIo = (url, opts) => {
      createdCount += 1;
      lastSocket = new MockSocket(url, opts);
      return lastSocket;
    };

    const user = { _id: "user-1" };
    const getToken = async () => "clerk-jwt-123";

    useAuthStore.getState().connectSocket(user, getToken, "sess-1", mockIo);
    useAuthStore.getState().connectSocket(user, getToken, "sess-1", mockIo);

    assert.equal(createdCount, 1);

    const authPayload = await new Promise((resolve) => {
      lastSocket.options.auth(resolve);
    });
    assert.deepEqual(authPayload, { token: "clerk-jwt-123" });
  });

  await t.test("presence events update onlineUsers cleanly without duplicates", () => {
    let socket;
    const mockIo = (url, opts) => {
      socket = new MockSocket(url, opts);
      return socket;
    };

    useAuthStore.getState().connectSocket({ _id: "user-1" }, async () => "tok", "sess-1", mockIo);

    socket.emit("presence:initial", { onlineUsers: ["user-1", "user-2", "user-2"] });
    assert.deepEqual(useAuthStore.getState().onlineUsers, ["user-1", "user-2"]);

    socket.emit("presence:user-online", { userId: "user-3" });
    socket.emit("presence:user-online", { userId: "user-3" });
    assert.deepEqual(useAuthStore.getState().onlineUsers, ["user-1", "user-2", "user-3"]);

    socket.emit("presence:user-offline", { userId: "user-2" });
    assert.deepEqual(useAuthStore.getState().onlineUsers, ["user-1", "user-3"]);
  });

  await t.test("11. clearAuth (logout) disconnects socket and clears onlineUsers", () => {
    let socket;
    const mockIo = (url, opts) => {
      socket = new MockSocket(url, opts);
      return socket;
    };

    useAuthStore.setState({ authUser: { _id: "user-1" } });
    useAuthStore.getState().connectSocket({ _id: "user-1" }, async () => "tok", "sess-1", mockIo);
    socket.emit("presence:initial", { onlineUsers: ["user-1", "user-2"] });

    useAuthStore.getState().clearAuth();

    assert.equal(socket.disconnected, true);
    assert.equal(useAuthStore.getState().socket, null);
    assert.deepEqual(useAuthStore.getState().onlineUsers, []);
    assert.equal(useAuthStore.getState().authUser, null);
  });

  await t.test("Authentication connect_error triggers skipCache token refresh on next attempt", async () => {
    let socket;
    const calls = [];
    const getToken = async (opts) => {
      calls.push(opts || null);
      return opts?.skipCache ? "fresh-token" : "stale-token";
    };

    useAuthStore.setState({ authUser: { _id: "user-1" } });
    useAuthStore.getState().connectSocket(
      { _id: "user-1" },
      getToken,
      "sess-1",
      (url, opts) => {
        socket = new MockSocket(url, opts);
        return socket;
      },
    );

    socket.emit("connect_error", new Error("Authentication error: Invalid or expired token"));
    assert.equal(useAuthStore.getState().forceTokenRefresh, true);

    const authPayload = await new Promise((resolve) => {
      socket.options.auth(resolve);
    });
    assert.deepEqual(authPayload, { token: "fresh-token" });
    assert.deepEqual(calls, [{ skipCache: true }]);
  });
});
