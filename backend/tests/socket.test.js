import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Server } from "socket.io";
import { io as ioc } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

import { configureSocketServer } from "../src/lib/socket.js";
import { createSocketAuthMiddleware } from "../src/lib/socketAuth.js";
import { PresenceManager, getUserRoom } from "../src/lib/presence.js";

const USERS = {
  clerk_alice: { _id: "65f000000000000000000001", clerkId: "clerk_alice", fullName: "Alice" },
  clerk_bob: { _id: "65f000000000000000000002", clerkId: "clerk_bob", fullName: "Bob" },
};

const TOKENS = {
  "valid-alice": { sub: "clerk_alice" },
  "valid-bob": { sub: "clerk_bob" },
};

function createTestHarness() {
  const httpServer = http.createServer();
  const io = new Server(httpServer);
  const presence = new PresenceManager();

  const authMiddleware = createSocketAuthMiddleware({
    secretKey: "test_secret_key",
    verifyTokenFn: async (token) => {
      if (token === "expired-token") {
        throw new Error("JWT is expired");
      }
      const payload = TOKENS[token];
      if (!payload) {
        throw new Error("Invalid JWT");
      }
      return payload;
    },
    findUserByClerkId: async (clerkId) => USERS[clerkId] || null,
  });

  configureSocketServer(io, { authMiddleware, presence });

  return new Promise((resolve) => {
    httpServer.listen(0, "127.0.0.1", () => {
      const { port } = httpServer.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        io,
        presence,
        close: () =>
          new Promise((done) => {
            io.close(() => httpServer.close(done));
          }),
      });
    });
  });
}

function connectClient(url, { token, query } = {}) {
  return new Promise((resolve, reject) => {
    const client = ioc(url, {
      transports: ["websocket"],
      reconnection: false,
      auth: token !== undefined ? { token } : undefined,
      query,
    });

    const onConnect = () => {
      cleanup();
      resolve(client);
    };

    const onError = (err) => {
      cleanup();
      client.close();
      reject(err);
    };

    const cleanup = () => {
      client.off("connect", onConnect);
      client.off("connect_error", onError);
    };

    client.on("connect", onConnect);
    client.on("connect_error", onError);
  });
}

function waitForEvent(emitter, eventName, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(eventName, handler);
      reject(new Error(`Timed out waiting for event "${eventName}"`));
    }, timeoutMs);

    function handler(data) {
      clearTimeout(timer);
      resolve(data);
    }

    emitter.once(eventName, handler);
  });
}

test("Socket.IO auth, rooms, presence, and multi-device delivery", async (t) => {
  const harness = await createTestHarness();
  t.after(() => harness.close());

  await t.test("1. Valid Clerk token connects successfully", async () => {
    const client = await connectClient(harness.url, { token: "valid-alice" });
    assert.equal(client.connected, true);
    client.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("2. Invalid token is rejected", async () => {
    await assert.rejects(
      () => connectClient(harness.url, { token: "invalid-token" }),
      /Authentication error: Invalid or expired token/,
    );
  });

  await t.test("3. Missing token is rejected", async () => {
    await assert.rejects(
      () => connectClient(harness.url),
      /Authentication error: Missing authentication token/,
    );
  });

  await t.test("12. Expired authentication token is rejected on new connections", async () => {
    await assert.rejects(
      () => connectClient(harness.url, { token: "expired-token" }),
      /Authentication error: Invalid or expired token/,
    );
  });

  await t.test("4 & 5. Query userId cannot impersonate another user and socket joins only its own room", async () => {
    const alice = await connectClient(harness.url, {
      token: "valid-alice",
      query: { userId: USERS.clerk_bob._id },
    });

    const serverSocket = harness.io.sockets.sockets.get(alice.id);
    assert.ok(serverSocket);
    assert.equal(serverSocket.data.userId, USERS.clerk_alice._id);
    assert.equal(serverSocket.rooms.has(getUserRoom(USERS.clerk_alice._id)), true);
    assert.equal(serverSocket.rooms.has(getUserRoom(USERS.clerk_bob._id)), false);

    alice.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("6, 7 & 8. Multiple tabs stay online until the final tab disconnects", async () => {
    const bob = await connectClient(harness.url, { token: "valid-bob" });

    const onlinePromise = waitForEvent(bob, "presence:user-online");
    const aliceTab1 = await connectClient(harness.url, { token: "valid-alice" });
    const onlineEvent = await onlinePromise;
    assert.equal(onlineEvent.userId, USERS.clerk_alice._id);

    // Second tab for Alice should not emit duplicate user-online
    let duplicateOnline = false;
    const onOnline = (payload) => {
      if (payload.userId === USERS.clerk_alice._id) duplicateOnline = true;
    };
    bob.on("presence:user-online", onOnline);

    const aliceTab2 = await connectClient(harness.url, { token: "valid-alice" });
    await new Promise((r) => setTimeout(r, 50));
    bob.off("presence:user-online", onOnline);
    assert.equal(duplicateOnline, false);
    assert.equal(harness.presence.getUserSocketCount(USERS.clerk_alice._id), 2);

    // Disconnecting tab 1 must NOT mark Alice offline
    let prematureOffline = false;
    const onOffline = (payload) => {
      if (payload.userId === USERS.clerk_alice._id) prematureOffline = true;
    };
    bob.on("presence:user-offline", onOffline);

    aliceTab1.close();
    await new Promise((r) => setTimeout(r, 50));
    bob.off("presence:user-offline", onOffline);
    assert.equal(prematureOffline, false);
    assert.equal(harness.presence.isUserOnline(USERS.clerk_alice._id), true);

    // Disconnecting final tab MUST mark Alice offline
    const offlinePromise = waitForEvent(bob, "presence:user-offline");
    aliceTab2.close();
    const offlineEvent = await offlinePromise;
    assert.equal(offlineEvent.userId, USERS.clerk_alice._id);
    assert.equal(harness.presence.isUserOnline(USERS.clerk_alice._id), false);

    bob.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("9. Messages emitted to receiver user room reach all connected devices", async () => {
    const bobTab1 = await connectClient(harness.url, { token: "valid-bob" });
    const bobTab2 = await connectClient(harness.url, { token: "valid-bob" });

    const msg1Promise = waitForEvent(bobTab1, "newMessage");
    const msg2Promise = waitForEvent(bobTab2, "newMessage");

    const sampleMessage = {
      _id: "msg-1",
      senderId: USERS.clerk_alice._id,
      receiverId: USERS.clerk_bob._id,
      text: "Hello across devices",
    };

    harness.io.to(getUserRoom(USERS.clerk_bob._id)).emit("newMessage", sampleMessage);

    const [msg1, msg2] = await Promise.all([msg1Promise, msg2Promise]);
    assert.equal(msg1.text, "Hello across devices");
    assert.equal(msg2.text, "Hello across devices");

    bobTab1.close();
    bobTab2.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("10. Reconnection restores correct initial presence", async () => {
    const bob = await connectClient(harness.url, { token: "valid-bob" });

    const aliceClient = ioc(harness.url, {
      transports: ["websocket"],
      reconnection: false,
      auth: { token: "valid-alice" },
    });

    const initialPromise = waitForEvent(aliceClient, "presence:initial");
    await waitForEvent(aliceClient, "connect");
    const initial = await initialPromise;

    assert.equal(initial.onlineUsers.includes(USERS.clerk_alice._id), true);
    assert.equal(initial.onlineUsers.includes(USERS.clerk_bob._id), true);

    aliceClient.close();
    bob.close();
    await new Promise((r) => setTimeout(r, 50));
  });
});
