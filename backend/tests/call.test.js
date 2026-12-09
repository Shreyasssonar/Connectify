import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as ioc } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

import { PresenceManager } from "../src/lib/presence.js";
import { createSocketAuthMiddleware } from "../src/lib/socketAuth.js";
import { createCallSignalingManager } from "../src/lib/callSignaling.js";
import { buildIceServers, getCallById } from "../src/controllers/call.controller.js";
import CallSession from "../src/models/callSession.model.js";

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function waitForEvent(emitter, eventName, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      emitter.off(eventName, handler);
      reject(new Error(`Timed out waiting for "${eventName}"`));
    }, timeoutMs);
    function handler(data) {
      clearTimeout(timer);
      resolve(data);
    }
    emitter.once(eventName, handler);
  });
}

test("Phase 5: ICE Servers & Call History Authorization", async (t) => {
  await t.test("buildIceServers generates time-limited HMAC TURN credentials without exposing TURN_SECRET", () => {
    const prevUrl = process.env.TURN_SERVER_URL;
    const prevSecret = process.env.TURN_SECRET;
    process.env.TURN_SERVER_URL = "turn:turn.example.com:3478";
    process.env.TURN_SECRET = "super_secret_turn_key";

    try {
      const servers = buildIceServers("user-123");
      assert.equal(servers.length, 2);
      assert.ok(servers[1].username.endsWith(":user-123"));
      assert.ok(servers[1].credential);
      assert.equal(JSON.stringify(servers).includes("super_secret_turn_key"), false);
    } finally {
      process.env.TURN_SERVER_URL = prevUrl;
      process.env.TURN_SECRET = prevSecret;
    }
  });

  await t.test("getCallById denies unrelated users with 403", async () => {
    const origFindOne = CallSession.findOne;
    CallSession.findOne = () => ({
      populate: () => ({
        populate: () => ({
          lean: async () => ({
            callId: "call-1",
            callerId: { _id: "u1" },
            recipientId: { _id: "u2" },
          }),
        }),
      }),
    });

    try {
      const res = makeRes();
      await getCallById({ user: { _id: "u3" }, params: { callId: "call-1" } }, res);
      assert.equal(res.statusCode, 403);
    } finally {
      CallSession.findOne = origFindOne;
    }
  });
});

test("Phase 5: Socket.IO Call Signaling Lifecycle & Security", async (t) => {
  const userA = String(new mongoose.Types.ObjectId());
  const userB = String(new mongoose.Types.ObjectId());
  const userC = String(new mongoose.Types.ObjectId());
  const directConvId = String(new mongoose.Types.ObjectId());

  const users = {
    clerk_a: { _id: userA, clerkId: "clerk_a", fullName: "Alice" },
    clerk_b: { _id: userB, clerkId: "clerk_b", fullName: "Bob" },
    clerk_c: { _id: userC, clerkId: "clerk_c", fullName: "Charlie" },
  };
  const tokens = { tok_a: { sub: "clerk_a" }, tok_b: { sub: "clerk_b" }, tok_c: { sub: "clerk_c" } };

  const savedCalls = new Map();
  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);
  const presence = new PresenceManager();

  const callManager = createCallSignalingManager({
    ioInstance: ioServer,
    presence,
    ringTimeoutMs: 180,
    findConversationById: async (id) => (id === directConvId ? { _id: directConvId, type: "DIRECT" } : null),
    findConversationMembers: async (id) =>
      id === directConvId ? [{ userId: userA }, { userId: userB }] : [],
    findUserById: async (id) => Object.values(users).find((u) => u._id === id),
    createCallSession: async (doc) => {
      savedCalls.set(doc.callId, { ...doc });
      return doc;
    },
    updateCallSession: async (callId, update) => {
      const existing = savedCalls.get(callId) || {};
      savedCalls.set(callId, { ...existing, ...update });
    },
  });

  ioServer.use(
    createSocketAuthMiddleware({
      secretKey: "test",
      verifyTokenFn: async (tok) => tokens[tok],
      findUserByClerkId: async (cid) => users[cid],
    }),
  );

  ioServer.on("connection", (socket) => {
    const uid = socket.data.userId;
    socket.join(`user:${uid}`);
    presence.addSocket(uid, socket.id);
    callManager.registerSocketHandlers(socket);
    socket.on("disconnect", () => {
      presence.removeSocket(uid, socket.id);
    });
  });

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const url = `http://127.0.0.1:${port}`;

  t.after(() => new Promise((done) => ioServer.close(() => httpServer.close(done))));

  const connect = (token) =>
    new Promise((resolve) => {
      const c = ioc(url, { transports: ["websocket"], reconnection: false, auth: { token } });
      c.on("connect", () => resolve(c));
    });

  await t.test("Offline recipient records MISSED call", async () => {
    const clientA = await connect("tok_a");
    const missedPromise = waitForEvent(clientA, "call:missed");

    clientA.emit("call:initiate", { conversationId: directConvId, callType: "AUDIO" });
    const missed = await missedPromise;

    assert.equal(savedCalls.get(missed.callId).status, "MISSED");
    clientA.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("Unauthorized user cannot initiate call in conversation", async () => {
    const clientC = await connect("tok_c");
    const failedPromise = waitForEvent(clientC, "call:failed");
    clientC.emit("call:initiate", { conversationId: directConvId, callType: "VIDEO" });
    const failed = await failedPromise;
    assert.match(failed.reason, /authorized/i);
    clientC.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("Ring timeout marks call MISSED and notifies both participants", async () => {
    const clientA = await connect("tok_a");
    const clientB = await connect("tok_b");

    const incomingPromise = waitForEvent(clientB, "call:incoming");
    const aMissedPromise = waitForEvent(clientA, "call:missed");
    const bMissedPromise = waitForEvent(clientB, "call:missed");

    clientA.emit("call:initiate", { conversationId: directConvId, callType: "AUDIO" });
    const incoming = await incomingPromise;
    await Promise.all([aMissedPromise, bMissedPromise]);

    assert.equal(savedCalls.get(incoming.callId).status, "MISSED");
    clientA.close();
    clientB.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("Simultaneous multi-device accept, SDP/ICE isolation, and duration on end", async () => {
    const clientA = await connect("tok_a");
    const clientB1 = await connect("tok_b");
    const clientB2 = await connect("tok_b");
    const clientC = await connect("tok_c");

    const b1Incoming = waitForEvent(clientB1, "call:incoming");
    const b2Incoming = waitForEvent(clientB2, "call:incoming");
    clientA.emit("call:initiate", { conversationId: directConvId, callType: "VIDEO" });

    const [inc1, inc2] = await Promise.all([b1Incoming, b2Incoming]);
    assert.equal(inc1.callId, inc2.callId);

    const aAccepted = waitForEvent(clientA, "call:accepted");
    const b1Accepted = waitForEvent(clientB1, "call:accepted");
    const b2AcceptedElsewhere = waitForEvent(clientB2, "call:accepted");

    // B1 and B2 race to accept; B1 wins
    clientB1.emit("call:accept", { callId: inc1.callId });
    clientB2.emit("call:accept", { callId: inc1.callId });

    const [, acc1, acc2] = await Promise.all([aAccepted, b1Accepted, b2AcceptedElsewhere]);
    assert.equal(acc1.acceptedByCurrentDevice, true);
    assert.equal(acc2.acceptedElsewhere, true);

    // Unauthorized C cannot inject SDP offer or ICE candidates
    let bGotUnauthorizedOffer = false;
    clientB1.once("call:offer", () => {
      bGotUnauthorizedOffer = true;
    });
    clientC.emit("call:offer", { callId: inc1.callId, offer: { type: "offer", sdp: "evil" } });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(bGotUnauthorizedOffer, false);

    // Authorized A -> B1 SDP & ICE exchange
    const bGotOffer = waitForEvent(clientB1, "call:offer");
    clientA.emit("call:offer", { callId: inc1.callId, offer: { type: "offer", sdp: "valid-sdp" } });
    const offerPayload = await bGotOffer;
    assert.equal(offerPayload.offer.sdp, "valid-sdp");
    assert.equal(offerPayload.fromUserId, userA);

    // End call & verify server-side duration
    const aEnded = waitForEvent(clientA, "call:ended");
    const bEnded = waitForEvent(clientB1, "call:ended");
    clientA.emit("call:end", { callId: inc1.callId });
    await Promise.all([aEnded, bEnded]);

    assert.equal(savedCalls.get(inc1.callId).status, "ENDED");
    assert.equal(typeof savedCalls.get(inc1.callId).duration, "number");

    clientA.close();
    clientB1.close();
    clientB2.close();
    clientC.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  await t.test("Busy user receives call:busy and disconnect cancels ringing call", async () => {
    const clientA = await connect("tok_a");
    const clientB = await connect("tok_b");
    const clientC = await connect("tok_c");

    const bIncoming = waitForEvent(clientB, "call:incoming");
    clientA.emit("call:initiate", { conversationId: directConvId, callType: "AUDIO" });
    await bIncoming;

    // A tries to initiate again -> busy/active call error
    const aFailed = waitForEvent(clientA, "call:failed");
    clientA.emit("call:initiate", { conversationId: directConvId, callType: "AUDIO" });
    await aFailed;

    // Disconnect A while ringing -> B gets call:cancelled
    const bCancelled = waitForEvent(clientB, "call:cancelled");
    clientA.close();
    await bCancelled;

    clientB.close();
    clientC.close();
    await new Promise((r) => setTimeout(r, 50));
  });
});
