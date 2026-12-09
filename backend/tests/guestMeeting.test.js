import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as ioc } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

import GuestParticipant from "../src/models/guestParticipant.model.js";
import Meeting from "../src/models/meeting.model.js";
import MeetingInvitation from "../src/models/meetingInvitation.model.js";
import MeetingParticipant from "../src/models/meetingParticipant.model.js";
import User from "../src/models/user.model.js";
import {
  computeEffectiveGuestPermissions,
  generateGuestInvitationToken,
  issueGuestToken,
  validateGuestSessionFromToken,
  verifyGuestToken,
} from "../src/lib/guestAuth.js";
import {
  admitGuest,
  blockGuest,
  joinAsGuest,
  updateGuestSettings,
  validateGuestInvitation,
} from "../src/controllers/guestMeeting.controller.js";
import { revokeMeetingGuestSessions } from "../src/lib/guestSignaling.js";
import { configureSocketServer, io } from "../src/lib/socket.js";
import { createSocketAuthMiddleware } from "../src/lib/socketAuth.js";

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

test("Phase 7: Guest Token Security & Permissions", async (t) => {
  await t.test("issueGuestToken & verifyGuestToken validate signature, scope, and expiry", () => {
    const token = issueGuestToken({ guestId: "g-1", meetingId: "m-1", tokenVersion: 1, ttlSeconds: 60 });
    const decoded = verifyGuestToken(token);
    assert.equal(decoded.guestId, "g-1");
    assert.equal(decoded.meetingId, "m-1");
    assert.equal(decoded.tokenVersion, 1);

    // Tampered token rejected
    assert.equal(verifyGuestToken(`${token}tamper`), null);

    // Expired token rejected
    const expired = issueGuestToken({ guestId: "g-1", meetingId: "m-1", tokenVersion: 1, ttlSeconds: -10 });
    assert.equal(verifyGuestToken(expired), null);
  });

  await t.test("validateGuestSessionFromToken enforces tokenVersion, status, and meeting scope", async () => {
    const token = issueGuestToken({ guestId: "g-1", meetingId: "m-1", tokenVersion: 1, ttlSeconds: 60 });

    // Mismatched meetingId -> rejected
    const wrongMeeting = await validateGuestSessionFromToken(token, {
      findGuestByGuestId: async () => ({ guestId: "g-1", meetingId: "m-OTHER", tokenVersion: 1, status: "ADMITTED" }),
      findMeetingById: async () => ({ _id: "m-1", status: "LIVE" }),
    });
    assert.equal(wrongMeeting.errorStatus, 401);

    // Revoked tokenVersion -> rejected
    const revoked = await validateGuestSessionFromToken(token, {
      findGuestByGuestId: async () => ({ guestId: "g-1", meetingId: "m-1", tokenVersion: 2, status: "ADMITTED" }),
      findMeetingById: async () => ({ _id: "m-1", status: "LIVE" }),
    });
    assert.equal(revoked.errorStatus, 401);

    // Blocked guest -> rejected
    const blocked = await validateGuestSessionFromToken(token, {
      findGuestByGuestId: async () => ({ guestId: "g-1", meetingId: "m-1", tokenVersion: 1, status: "BLOCKED" }),
      findMeetingById: async () => ({ _id: "m-1", status: "LIVE" }),
    });
    assert.equal(blocked.errorStatus, 403);
  });

  await t.test("computeEffectiveGuestPermissions enforces host overrides", () => {
    const perms = computeEffectiveGuestPermissions(
      { settings: { allowGuestChat: false, allowGuestMicrophone: true, allowGuestCamera: false, allowGuestScreenSharing: false } },
      { permissions: { canChat: true, canUseMicrophone: true, canUseCamera: true, canShareScreen: true } },
    );
    assert.deepEqual(perms, {
      canChat: false,
      canUseMicrophone: true,
      canUseCamera: false,
      canShareScreen: false,
    });
  });
});

test("Phase 7: Guest Invitations, Waiting Room, Admission & Blocking", async (t) => {
  const hostId = new mongoose.Types.ObjectId();
  const outsiderId = new mongoose.Types.ObjectId();
  const meetingId = new mongoose.Types.ObjectId();
  const invId = new mongoose.Types.ObjectId();
  const { rawToken, tokenHash } = generateGuestInvitationToken();

  await t.test("validateGuestInvitation rejects invalid, expired, and revoked tokens", async () => {
    const origInvFindOne = MeetingInvitation.findOne;
    const origMeetingFindById = Meeting.findById;
    const origUserFindById = User.findById;

    try {
      MeetingInvitation.findOne = async () => null;
      const res404 = makeRes();
      await validateGuestInvitation({ params: { token: rawToken }, ip: "1.1.1.1" }, res404);
      assert.equal(res404.statusCode, 404);

      MeetingInvitation.findOne = async () => ({ _id: invId, meetingId, status: "REVOKED", revokedAt: new Date() });
      const resRevoked = makeRes();
      await validateGuestInvitation({ params: { token: rawToken }, ip: "1.1.1.2" }, resRevoked);
      assert.equal(resRevoked.statusCode, 410);

      MeetingInvitation.findOne = async () => ({
        _id: invId,
        meetingId,
        tokenHash,
        status: "PENDING",
        expiresAt: new Date(Date.now() + 60_000),
        maxUses: null,
        useCount: 0,
      });
      Meeting.findById = async () => ({
        _id: meetingId,
        title: "Town Hall",
        hostId,
        status: "LIVE",
        settings: { allowGuestJoining: true, requireHostApproval: true },
      });
      User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: "Alice" }) }) });

      const resOk = makeRes();
      await validateGuestInvitation({ params: { token: rawToken }, ip: "1.1.1.3" }, resOk);
      assert.equal(resOk.statusCode, 200);
      assert.equal(resOk.body.valid, true);
      assert.equal(resOk.body.meeting.title, "Town Hall");
    } finally {
      MeetingInvitation.findOne = origInvFindOne;
      Meeting.findById = origMeetingFindById;
      User.findById = origUserFindById;
    }
  });

  await t.test("joinAsGuest enforces waiting room, auto-admission, maxGuests, and blocked rejoining", async () => {
    const origInvFindOne = MeetingInvitation.findOne;
    const origInvUpdateOne = MeetingInvitation.updateOne;
    const origMeetingFindById = Meeting.findById;
    const origPartFind = MeetingParticipant.find;
    const origGuestFindOne = GuestParticipant.findOne;
    const origGuestCount = GuestParticipant.countDocuments;
    const origGuestCreate = GuestParticipant.create;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });
    MeetingInvitation.findOne = async () => ({
      _id: invId,
      meetingId,
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000),
      maxUses: null,
      useCount: 0,
    });
    MeetingInvitation.updateOne = async () => ({ modifiedCount: 1 });
    MeetingParticipant.find = () => ({ select: () => ({ lean: async () => [{ userId: hostId }] }) });
    GuestParticipant.create = async (doc) => ({ ...doc, createdAt: new Date() });

    try {
      // Blocked email cannot rejoin
      Meeting.findById = async () => ({
        _id: meetingId,
        title: "Demo",
        status: "LIVE",
        settings: { allowGuestJoining: true, requireHostApproval: true, maxGuests: 10 },
      });
      GuestParticipant.findOne = () => ({ lean: async () => ({ status: "BLOCKED" }) });
      const resBlocked = makeRes();
      await joinAsGuest(
        { params: { token: rawToken }, body: { displayName: "Eve", email: "eve@example.com" }, ip: "2.2.2.1" },
        resBlocked,
      );
      assert.equal(resBlocked.statusCode, 403);

      // Waiting room when requireHostApproval = true
      GuestParticipant.findOne = () => ({ lean: async () => null });
      GuestParticipant.countDocuments = async () => 0;
      const resWait = makeRes();
      await joinAsGuest(
        { params: { token: rawToken }, body: { displayName: "  Guest One  " }, ip: "2.2.2.2" },
        resWait,
      );
      assert.equal(resWait.statusCode, 201);
      assert.equal(resWait.body.guest.status, "WAITING");
      assert.ok(resWait.body.guestToken);

      // Auto-admit when requireHostApproval = false
      Meeting.findById = async () => ({
        _id: meetingId,
        title: "Demo",
        status: "LIVE",
        settings: { allowGuestJoining: true, requireHostApproval: false, maxGuests: 10 },
      });
      const resAdmit = makeRes();
      await joinAsGuest(
        { params: { token: rawToken }, body: { displayName: "Guest Two" }, ip: "2.2.2.3" },
        resAdmit,
      );
      assert.equal(resAdmit.statusCode, 201);
      assert.equal(resAdmit.body.guest.status, "ADMITTED");

      // Max guests enforced
      GuestParticipant.countDocuments = async () => 10;
      const resFull = makeRes();
      await joinAsGuest(
        { params: { token: rawToken }, body: { displayName: "Guest Three" }, ip: "2.2.2.4" },
        resFull,
      );
      assert.equal(resFull.statusCode, 403);
    } finally {
      MeetingInvitation.findOne = origInvFindOne;
      MeetingInvitation.updateOne = origInvUpdateOne;
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.find = origPartFind;
      GuestParticipant.findOne = origGuestFindOne;
      GuestParticipant.countDocuments = origGuestCount;
      GuestParticipant.create = origGuestCreate;
      io.to = origIoTo;
    }
  });

  await t.test("Host admit, block, settings update, and meeting-end revocation work with authorization", async () => {
    const origMeetingFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;
    const origPartFind = MeetingParticipant.find;
    const origGuestFindOne = GuestParticipant.findOne;
    const origGuestUpdateMany = GuestParticipant.updateMany;
    const origIoTo = io.to;
    const origIoIn = io.in;

    const guestDoc = {
      meetingId,
      guestId: "g-100",
      displayName: "Guest 100",
      status: "WAITING",
      tokenVersion: 1,
      async save() {
        return this;
      },
    };
    const meetingDoc = {
      _id: meetingId,
      status: "LIVE",
      settings: { allowGuestChat: true, allowGuestMicrophone: true, allowGuestCamera: true, allowGuestScreenSharing: false },
      async save() {
        return this;
      },
    };

    Meeting.findById = async () => meetingDoc;
    MeetingParticipant.find = () => ({ select: () => ({ lean: async () => [{ userId: hostId }] }) });
    GuestParticipant.findOne = async () => guestDoc;
    io.to = () => ({ emit: () => {} });
    io.in = () => ({ disconnectSockets: () => {} });

    try {
      // Non-host/non-cohost rejected with 403
      MeetingParticipant.findOne = async () => null;
      const resDenied = makeRes();
      await admitGuest(
        { user: { _id: outsiderId }, params: { meetingId: String(meetingId), guestId: "g-100" } },
        resDenied,
      );
      assert.equal(resDenied.statusCode, 403);

      // Host admits guest
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      const resAdmit = makeRes();
      await admitGuest(
        { user: { _id: hostId }, params: { meetingId: String(meetingId), guestId: "g-100" } },
        resAdmit,
      );
      assert.equal(resAdmit.statusCode, 200);
      assert.equal(guestDoc.status, "ADMITTED");

      // Host blocks guest -> increments tokenVersion
      const resBlock = makeRes();
      await blockGuest(
        { user: { _id: hostId }, params: { meetingId: String(meetingId), guestId: "g-100" } },
        resBlock,
      );
      assert.equal(resBlock.statusCode, 200);
      assert.equal(guestDoc.status, "BLOCKED");
      assert.equal(guestDoc.tokenVersion, 2);

      // Host updates guest settings
      const resSettings = makeRes();
      await updateGuestSettings(
        { user: { _id: hostId }, params: { meetingId: String(meetingId) }, body: { allowGuestChat: false } },
        resSettings,
      );
      assert.equal(resSettings.statusCode, 200);
      assert.equal(resSettings.body.permissions.canChat, false);

      // Meeting end revokes guest sessions
      let revokedMany = false;
      GuestParticipant.updateMany = async () => {
        revokedMany = true;
        return { modifiedCount: 1 };
      };
      await revokeMeetingGuestSessions(io, meetingId);
      assert.equal(revokedMany, true);
    } finally {
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.findOne = origPartFindOne;
      MeetingParticipant.find = origPartFind;
      GuestParticipant.findOne = origGuestFindOne;
      GuestParticipant.updateMany = origGuestUpdateMany;
      io.to = origIoTo;
      io.in = origIoIn;
    }
  });
});

test("Phase 7: Guest Socket.IO Authentication & Isolation", async (t) => {
  const meetingId = String(new mongoose.Types.ObjectId());
  const guestId = "guest-uuid-1";
  const guestToken = issueGuestToken({ guestId, meetingId, tokenVersion: 1, ttlSeconds: 60 });

  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);

  configureSocketServer(ioServer, {
    authMiddleware: createSocketAuthMiddleware({
      secretKey: "test",
      validateGuestTokenFn: async (tok) => {
        if (tok === guestToken) {
          return {
            guest: { guestId, meetingId, status: "ADMITTED", tokenVersion: 1, displayName: "Guest" },
            meeting: { _id: meetingId, status: "LIVE" },
          };
        }
        return { errorStatus: 401, errorMessage: "Invalid guest token" };
      },
    }),
  });

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const url = `http://127.0.0.1:${port}`;
  t.after(() => new Promise((done) => ioServer.close(() => httpServer.close(done))));

  // Invalid guest token rejected
  await assert.rejects(
    () =>
      new Promise((resolve, reject) => {
        const c = ioc(url, {
          transports: ["websocket"],
          reconnection: false,
          auth: { guestToken: "bad-guest-token" },
        });
        c.on("connect", () => resolve(c));
        c.on("connect_error", (err) => {
          c.close();
          reject(err);
        });
      }),
    /Authentication error/,
  );

  // Valid guest token connects in isolated guest context (no userId, only guest & meeting rooms)
  const guestClient = await new Promise((resolve) => {
    const c = ioc(url, {
      transports: ["websocket"],
      reconnection: false,
      auth: { guestToken },
    });
    c.on("connect", () => resolve(c));
  });

  const serverSocket = ioServer.sockets.sockets.get(guestClient.id);
  assert.equal(serverSocket.data.isGuest, true);
  assert.equal(serverSocket.data.guestId, guestId);
  assert.equal(serverSocket.data.userId, undefined);
  assert.equal(serverSocket.rooms.has(`meeting-guest:${meetingId}`), true);
  assert.equal(serverSocket.rooms.has(`guest:${guestId}`), true);

  guestClient.close();
  await new Promise((r) => setTimeout(r, 50));
});
