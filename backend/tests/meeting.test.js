import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as ioc } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

import Meeting from "../src/models/meeting.model.js";
import MeetingParticipant from "../src/models/meetingParticipant.model.js";
import MeetingInvitation from "../src/models/meetingInvitation.model.js";
import User from "../src/models/user.model.js";
import {
  generateMeetingCode,
  isValidIanaTimezone,
  parseMeetingSchedule,
  zonedDateTimeToUtc,
} from "../src/lib/meetingHelpers.js";
import { processDueMeetingReminders } from "../src/lib/meetingReminders.js";
import { createMeetingSignalingManager } from "../src/lib/meetingSignaling.js";
import { createSocketAuthMiddleware } from "../src/lib/socketAuth.js";
import {
  cancelMeeting,
  createInstantMeeting,
  createScheduledMeeting,
  endMeeting,
  updateParticipantRole,
  validateJoinByCode,
} from "../src/controllers/meeting.controller.js";
import { io } from "../src/lib/socket.js";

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

test("Phase 6: Meeting Helpers & Timezone Validation", () => {
  const codes = new Set(Array.from({ length: 50 }, () => generateMeetingCode()));
  assert.equal(codes.size, 50);
  for (const c of codes) {
    assert.match(c, /^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
  }

  assert.equal(isValidIanaTimezone("Asia/Kolkata"), true);
  assert.equal(isValidIanaTimezone("Invalid/Zone"), false);

  // 2026-07-01 10:00 in America/New_York (EDT = UTC-4) -> 14:00 UTC
  const utcEdt = zonedDateTimeToUtc("2026-07-01", "10:00", "America/New_York");
  assert.equal(utcEdt.toISOString(), "2026-07-01T14:00:00.000Z");

  // Past scheduling rejected
  const past = parseMeetingSchedule({
    date: "2020-01-01",
    startTime: "10:00",
    endTime: "11:00",
    timezone: "UTC",
  });
  assert.match(past.error, /past/i);

  // End before start rejected
  const badOrder = parseMeetingSchedule({
    date: "2099-01-01",
    startTime: "12:00",
    endTime: "11:00",
    timezone: "UTC",
  });
  assert.match(badOrder.error, /after/i);
});

test("Phase 6: Meeting Controllers, Permissions & Reminders", async (t) => {
  const hostId = new mongoose.Types.ObjectId();
  const guestUserId = new mongoose.Types.ObjectId();
  const outsiderId = new mongoose.Types.ObjectId();
  const meetingId = new mongoose.Types.ObjectId();

  await t.test("createInstantMeeting assigns HOST and sets LIVE status", async () => {
    const origFindOne = Meeting.findOne;
    const origCreate = Meeting.create;
    const origPartCreate = MeetingParticipant.create;
    const origPartFind = MeetingParticipant.find;
    const origUserFindById = User.findById;
    const origIoTo = io.to;

    let createdPart = null;
    Meeting.findOne = async () => null;
    Meeting.create = async (doc) => ({ _id: meetingId, ...doc, toObject() { return this; } });
    MeetingParticipant.create = async (doc) => {
      createdPart = doc;
      return doc;
    };
    MeetingParticipant.find = (q) => {
      if (q && q.status) {
        return { select: () => ({ lean: async () => [{ userId: hostId }] }) };
      }
      return {
        populate: () => ({
          lean: async () => [{ _id: new mongoose.Types.ObjectId(), userId: { _id: hostId, fullName: "Alice" }, role: "HOST", status: "JOINED" }],
        }),
      };
    };
    User.findById = () => ({ select: () => ({ lean: async () => ({ _id: hostId, fullName: "Alice" }) }) });
    io.to = () => ({ emit: () => {} });

    try {
      const res = makeRes();
      await createInstantMeeting(
        { user: { _id: hostId, fullName: "Alice" }, body: { title: "Quick Sync" } },
        res,
      );
      assert.equal(res.statusCode, 201);
      assert.equal(res.body.status, "LIVE");
      assert.equal(createdPart.role, "HOST");
      assert.equal(createdPart.status, "JOINED");
    } finally {
      Meeting.findOne = origFindOne;
      Meeting.create = origCreate;
      MeetingParticipant.create = origPartCreate;
      MeetingParticipant.find = origPartFind;
      User.findById = origUserFindById;
      io.to = origIoTo;
    }
  });

  await t.test("createScheduledMeeting creates email invitation records with honest NOT_CONFIGURED status", async () => {
    const origCreate = Meeting.create;
    const origPartCreate = MeetingParticipant.create;
    const origPartFind = MeetingParticipant.find;
    const origInvCreate = MeetingInvitation.create;
    const origUserFindById = User.findById;
    const origIoTo = io.to;

    Meeting.create = async (doc) => ({ _id: meetingId, ...doc, toObject() { return this; } });
    MeetingParticipant.create = async (doc) => doc;
    MeetingParticipant.find = (q) => {
      if (q && q.status) {
        return { select: () => ({ lean: async () => [{ userId: hostId }] }) };
      }
      return {
        populate: () => ({
          lean: async () => [{ _id: new mongoose.Types.ObjectId(), userId: { _id: hostId, fullName: "Alice" }, role: "HOST", status: "ACCEPTED" }],
        }),
      };
    };
    MeetingInvitation.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc });
    User.findById = () => ({ select: () => ({ lean: async () => ({ _id: hostId, fullName: "Alice" }) }) });
    io.to = () => ({ emit: () => {} });

    try {
      const res = makeRes();
      await createScheduledMeeting(
        {
          user: { _id: hostId, fullName: "Alice" },
          body: {
            title: "Roadmap Review",
            date: "2099-05-01",
            startTime: "10:00",
            endTime: "11:00",
            timezone: "UTC",
            inviteeEmails: ["ext@example.com"],
          },
        },
        res,
      );
      assert.equal(res.statusCode, 201);
      assert.equal(res.body.status, "SCHEDULED");
      assert.equal(res.body.emailInvitations[0].email, "ext@example.com");
      assert.equal(res.body.emailInvitations[0].emailDeliveryStatus, "NOT_CONFIGURED");
    } finally {
      Meeting.create = origCreate;
      MeetingParticipant.create = origPartCreate;
      MeetingParticipant.find = origPartFind;
      MeetingInvitation.create = origInvCreate;
      User.findById = origUserFindById;
      io.to = origIoTo;
    }
  });

  await t.test("validateJoinByCode handles invalid, cancelled, private, and too-early meetings", async () => {
    const origFindOne = Meeting.findOne;
    const origPartFindOne = MeetingParticipant.findOne;

    try {
      Meeting.findOne = async () => null;
      const res404 = makeRes();
      await validateJoinByCode({ user: { _id: guestUserId }, params: { meetingCode: "bad-code" } }, res404);
      assert.equal(res404.statusCode, 404);

      Meeting.findOne = async () => ({ _id: meetingId, status: "CANCELLED" });
      const res410 = makeRes();
      await validateJoinByCode({ user: { _id: guestUserId }, params: { meetingCode: "abc-defg-hij" } }, res410);
      assert.equal(res410.statusCode, 410);

      Meeting.findOne = async () => ({ _id: meetingId, status: "LIVE", visibility: "PRIVATE" });
      MeetingParticipant.findOne = () => ({ lean: async () => null });
      const resPriv = makeRes();
      await validateJoinByCode({ user: { _id: outsiderId }, params: { meetingCode: "abc-defg-hij" } }, resPriv);
      assert.equal(resPriv.statusCode, 403);

      Meeting.findOne = async () => ({
        _id: meetingId,
        status: "SCHEDULED",
        visibility: "INVITE_ONLY",
        scheduledStartAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
        settings: { allowEarlyJoinMinutes: 15 },
      });
      MeetingParticipant.findOne = () => ({ lean: async () => ({ status: "INVITED" }) });
      const resEarly = makeRes();
      await validateJoinByCode({ user: { _id: guestUserId }, params: { meetingCode: "abc-defg-hij" } }, resEarly);
      assert.equal(resEarly.statusCode, 403);
      assert.equal(resEarly.body.status, "TOO_EARLY");
    } finally {
      Meeting.findOne = origFindOne;
      MeetingParticipant.findOne = origPartFindOne;
    }
  });

  await t.test("Only HOST can promote co-host, end, or cancel meeting", async () => {
    const origFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;

    Meeting.findById = async () => ({
      _id: meetingId,
      hostId,
      status: "LIVE",
      auditLog: [],
    });
    MeetingParticipant.findOne = async ({ userId }) =>
      String(userId) === String(outsiderId)
        ? { role: "CO_HOST", status: "JOINED" }
        : { role: "PARTICIPANT", status: "JOINED" };

    try {
      const resRole = makeRes();
      await updateParticipantRole(
        {
          user: { _id: outsiderId },
          params: { meetingId: String(meetingId), userId: String(guestUserId) },
          body: { role: "CO_HOST" },
        },
        resRole,
      );
      assert.equal(resRole.statusCode, 403);

      const resEnd = makeRes();
      await endMeeting({ user: { _id: outsiderId }, params: { meetingId: String(meetingId) } }, resEnd);
      assert.equal(resEnd.statusCode, 403);

      const resCancel = makeRes();
      await cancelMeeting({ user: { _id: outsiderId }, params: { meetingId: String(meetingId) } }, resCancel);
      assert.equal(resCancel.statusCode, 403);
    } finally {
      Meeting.findById = origFindById;
      MeetingParticipant.findOne = origPartFindOne;
    }
  });

  await t.test("processDueMeetingReminders is idempotent", async () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const meetingDoc = {
      _id: meetingId,
      title: "Standup",
      meetingCode: "abc-defg-hij",
      meetingLink: "http://localhost:5173/meetings/join/abc-defg-hij",
      scheduledStartAt: new Date("2026-01-01T10:05:00Z"),
      timezone: "UTC",
      settings: { reminderMinutesBefore: 10 },
      reminderSentAt: null,
    };

    const emitted = [];
    const deps = {
      now,
      findCandidateMeetings: async () => (meetingDoc.reminderSentAt ? [] : [meetingDoc]),
      claimMeetingReminder: async (_id, claimedAt) => {
        if (meetingDoc.reminderSentAt) return null;
        meetingDoc.reminderSentAt = claimedAt;
        return meetingDoc;
      },
      findParticipants: async () => [{ userId: hostId }, { userId: guestUserId }],
      emitReminder: (rooms, payload) => emitted.push({ rooms, payload }),
    };

    const firstCount = await processDueMeetingReminders(deps);
    const secondCount = await processDueMeetingReminders(deps);

    assert.equal(firstCount, 1);
    assert.equal(secondCount, 0);
    assert.equal(emitted.length, 1);
  });
});

test("Phase 6: Socket.IO Meeting Events Authorization", async (t) => {
  const hostId = String(new mongoose.Types.ObjectId());
  const inviteeId = String(new mongoose.Types.ObjectId());
  const outsiderId = String(new mongoose.Types.ObjectId());
  const meetingId = String(new mongoose.Types.ObjectId());

  const users = {
    clerk_h: { _id: hostId, clerkId: "clerk_h", fullName: "Alice" },
    clerk_i: { _id: inviteeId, clerkId: "clerk_i", fullName: "Bob" },
    clerk_o: { _id: outsiderId, clerkId: "clerk_o", fullName: "Charlie" },
  };
  const tokens = { tok_h: { sub: "clerk_h" }, tok_i: { sub: "clerk_i" }, tok_o: { sub: "clerk_o" } };

  const participants = new Map([
    [hostId, { meetingId, userId: hostId, role: "HOST", status: "ACCEPTED", async save() {} }],
  ]);

  const httpServer = http.createServer();
  const ioServer = new Server(httpServer);

  const meetingSignaling = createMeetingSignalingManager({
    ioInstance: ioServer,
    findMeetingById: async (id) =>
      id === meetingId ? { _id: meetingId, title: "Sync", meetingCode: "aaa-bbbb-ccc", status: "SCHEDULED", settings: {} } : null,
    findParticipant: async (_m, uid) => participants.get(String(uid)) || null,
    findParticipants: async () => Array.from(participants.values()),
    upsertInvitedParticipant: async (_m, uid) => {
      participants.set(String(uid), { meetingId, userId: uid, role: "PARTICIPANT", status: "INVITED", async save() {} });
    },
    findUserById: async (uid) => Object.values(users).find((u) => u._id === uid),
  });

  ioServer.use(
    createSocketAuthMiddleware({
      secretKey: "test",
      verifyTokenFn: async (tok) => tokens[tok],
      findUserByClerkId: async (cid) => users[cid],
    }),
  );

  ioServer.on("connection", (socket) => {
    socket.join(`user:${socket.data.userId}`);
    meetingSignaling.registerSocketHandlers(socket);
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

  const hostClient = await connect("tok_h");
  const inviteeClient = await connect("tok_i");
  const outsiderClient = await connect("tok_o");

  // Outsider cannot invite
  let receivedUnauthorized = false;
  inviteeClient.once("meeting:invitation-received", () => {
    receivedUnauthorized = true;
  });
  outsiderClient.emit("meeting:invite", { meetingId, userId: inviteeId });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(receivedUnauthorized, false);

  // Host invites invitee
  const inviteReceived = new Promise((resolve) =>
    inviteeClient.once("meeting:invitation-received", resolve),
  );
  hostClient.emit("meeting:invite", { meetingId, userId: inviteeId });
  const invPayload = await inviteReceived;
  assert.equal(invPayload.meetingId, meetingId);

  // Invitee accepts
  const hostGotAccept = new Promise((resolve) =>
    hostClient.once("meeting:invitation-updated", resolve),
  );
  inviteeClient.emit("meeting:accept-invitation", { meetingId });
  const accPayload = await hostGotAccept;
  assert.equal(accPayload.status, "ACCEPTED");

  hostClient.close();
  inviteeClient.close();
  outsiderClient.close();
  await new Promise((r) => setTimeout(r, 50));
});
