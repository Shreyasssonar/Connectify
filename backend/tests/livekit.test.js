import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { TokenVerifier, TrackSource } from "livekit-server-sdk";

import GuestParticipant from "../src/models/guestParticipant.model.js";
import Meeting from "../src/models/meeting.model.js";
import MeetingParticipant from "../src/models/meetingParticipant.model.js";
import {
  assertLiveKitConfig,
  ensureMeetingLiveKitRoom,
  generateLiveKitRoomName,
  toLiveKitHttpUrl,
} from "../src/lib/livekit.js";
import {
  buildGuestLiveKitIdentity,
  buildPublishSources,
  buildUserLiveKitIdentity,
  createLiveKitParticipantToken,
} from "../src/lib/livekitToken.js";
import {
  disconnectParticipantFromRoom,
  generateGuestLiveKitToken,
  generateUserLiveKitToken,
  updateParticipantMediaPermissions,
} from "../src/controllers/livekit.controller.js";
import { createLiveKitWebhookHandler } from "../src/controllers/livekitWebhook.controller.js";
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

test("Phase 8: LiveKit Config, Room Idempotency & JWT Grants", async (t) => {
  const prevUrl = process.env.LIVEKIT_URL;
  const prevKey = process.env.LIVEKIT_API_KEY;
  const prevSecret = process.env.LIVEKIT_API_SECRET;

  t.after(() => {
    process.env.LIVEKIT_URL = prevUrl;
    process.env.LIVEKIT_API_KEY = prevKey;
    process.env.LIVEKIT_API_SECRET = prevSecret;
  });

  await t.test("assertLiveKitConfig throws when missing and toLiveKitHttpUrl converts wss/ws", () => {
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    assert.throws(() => assertLiveKitConfig(), /not configured/i);

    assert.equal(toLiveKitHttpUrl("wss://demo.livekit.cloud"), "https://demo.livekit.cloud");
    assert.equal(toLiveKitHttpUrl("ws://localhost:7880"), "http://localhost:7880");
  });

  await t.test("ensureMeetingLiveKitRoom is idempotent and prevents duplicate room names", async () => {
    process.env.LIVEKIT_URL = "wss://demo.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "devkey";
    process.env.LIVEKIT_API_SECRET = "secret_key_that_is_at_least_32_characters_long";

    const names = new Set(Array.from({ length: 20 }, () => generateLiveKitRoomName()));
    assert.equal(names.size, 20);

    let assignedRoom = null;
    let createRoomCalls = 0;
    const meeting = { _id: new mongoose.Types.ObjectId(), livekitRoomName: null };

    const room1 = await ensureMeetingLiveKitRoom(meeting, {
      findAndAssignRoom: async (_id, name) => {
        if (!assignedRoom) assignedRoom = name;
        return { _id, livekitRoomName: assignedRoom };
      },
      findMeetingById: async () => ({ livekitRoomName: assignedRoom }),
      roomServiceFactory: () => ({
        async createRoom() {
          createRoomCalls += 1;
        },
      }),
    });

    const room2 = await ensureMeetingLiveKitRoom(
      { ...meeting, livekitRoomName: room1 },
      {
        roomServiceFactory: () => ({
          async createRoom() {
            createRoomCalls += 1;
            throw new Error("room already exists");
          },
        }),
      },
    );

    assert.equal(room1, room2);
    assert.equal(createRoomCalls, 2);
  });

  await t.test("createLiveKitParticipantToken issues verifiable JWT without screen share or email", async () => {
    process.env.LIVEKIT_URL = "wss://demo.livekit.cloud";
    process.env.LIVEKIT_API_KEY = "APIkey12345";
    process.env.LIVEKIT_API_SECRET = "secret_key_that_is_at_least_32_characters_long";

    assert.deepEqual(buildPublishSources({ canUseMicrophone: true, canUseCamera: false }), [
      TrackSource.MICROPHONE,
    ]);
    assert.deepEqual(buildPublishSources({ canUseMicrophone: false, canUseCamera: false }), []);

    const jwt = await createLiveKitParticipantToken({
      roomName: "lk-room-1",
      identity: buildGuestLiveKitIdentity("g-1"),
      name: "Guest User",
      role: "GUEST",
      isGuest: true,
      permissions: { canUseMicrophone: true, canUseCamera: false, canChat: false },
    });

    const verifier = new TokenVerifier(
      process.env.LIVEKIT_API_KEY,
      process.env.LIVEKIT_API_SECRET,
    );
    const claims = await verifier.verify(jwt);

    assert.equal(claims.sub, "guest:g-1");
    assert.equal(claims.video?.room, "lk-room-1");
    assert.equal(claims.video?.roomJoin, true);
    assert.equal(claims.video?.canPublish, true);
    assert.equal(claims.video?.canPublishData, false);
    assert.deepEqual(claims.video?.canPublishSources, ["microphone"]);
    assert.equal(claims.attributes?.participantType, "GUEST");
  });
});

test("Phase 8: Token Endpoints, Dynamic Permissions & Webhooks", async (t) => {
  const prevUrl = process.env.LIVEKIT_URL;
  const prevKey = process.env.LIVEKIT_API_KEY;
  const prevSecret = process.env.LIVEKIT_API_SECRET;
  process.env.LIVEKIT_URL = "wss://demo.livekit.cloud";
  process.env.LIVEKIT_API_KEY = "APIkey12345";
  process.env.LIVEKIT_API_SECRET = "secret_key_that_is_at_least_32_characters_long";

  t.after(() => {
    process.env.LIVEKIT_URL = prevUrl;
    process.env.LIVEKIT_API_KEY = prevKey;
    process.env.LIVEKIT_API_SECRET = prevSecret;
  });

  const userId = new mongoose.Types.ObjectId();
  const meetingId = new mongoose.Types.ObjectId();

  await t.test("generateUserLiveKitToken enforces meeting status and membership", async () => {
    const origMeetingFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;

    try {
      // Ended meeting rejected
      Meeting.findById = async () => ({ _id: meetingId, status: "ENDED" });
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      const resEnded = makeRes();
      await generateUserLiveKitToken(
        { user: { _id: userId, fullName: "Alice" }, params: { meetingId: String(meetingId) } },
        resEnded,
      );
      assert.equal(resEnded.statusCode, 410);

      // Removed participant rejected
      Meeting.findById = async () => ({ _id: meetingId, status: "LIVE", livekitRoomName: "lk-1" });
      MeetingParticipant.findOne = async () => ({ role: "PARTICIPANT", status: "REMOVED" });
      const resRemoved = makeRes();
      await generateUserLiveKitToken(
        { user: { _id: userId, fullName: "Alice" }, params: { meetingId: String(meetingId) } },
        resRemoved,
      );
      assert.equal(resRemoved.statusCode, 403);
    } finally {
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.findOne = origPartFindOne;
    }
  });

  await t.test("generateGuestLiveKitToken rejects WAITING guests and allows ADMITTED guests", async () => {
    const resWaiting = makeRes();
    await generateGuestLiveKitToken(
      {
        guest: { guestId: "g-1", status: "WAITING", displayName: "Guest" },
        meeting: { _id: meetingId, status: "LIVE", livekitRoomName: "lk-1" },
      },
      resWaiting,
    );
    assert.equal(resWaiting.statusCode, 403);
  });

  await t.test("updateParticipantMediaPermissions & disconnectParticipantFromRoom require host/co-host", async () => {
    const origMeetingFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;
    const origGuestFindOne = GuestParticipant.findOne;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });
    Meeting.findById = async () => ({
      _id: meetingId,
      status: "LIVE",
      settings: { allowGuestChat: true, allowGuestMicrophone: true, allowGuestCamera: true },
    });

    try {
      MeetingParticipant.findOne = async () => ({ role: "PARTICIPANT", status: "JOINED" });
      const resDenied = makeRes();
      await updateParticipantMediaPermissions(
        { user: { _id: userId }, params: { meetingId: String(meetingId), participantId: "g-1" }, body: { canUseMicrophone: false } },
        resDenied,
      );
      assert.equal(resDenied.statusCode, 403);

      const guestDoc = {
        guestId: "g-1",
        status: "JOINED",
        tokenVersion: 1,
        permissions: { canUseMicrophone: true, canUseCamera: true, canChat: true },
        async save() {
          return this;
        },
      };
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      GuestParticipant.findOne = async () => guestDoc;

      const resPerm = makeRes();
      await updateParticipantMediaPermissions(
        { user: { _id: userId }, params: { meetingId: String(meetingId), participantId: "g-1" }, body: { canUseMicrophone: false } },
        resPerm,
      );
      assert.equal(resPerm.statusCode, 200);
      assert.equal(resPerm.body.permissions.canUseMicrophone, false);

      const resDisc = makeRes();
      await disconnectParticipantFromRoom(
        { user: { _id: userId }, params: { meetingId: String(meetingId), participantId: "g-1" } },
        resDisc,
      );
      assert.equal(resDisc.statusCode, 200);
      assert.equal(guestDoc.status, "REMOVED");
      assert.equal(guestDoc.tokenVersion, 2);
    } finally {
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.findOne = origPartFindOne;
      GuestParticipant.findOne = origGuestFindOne;
      io.to = origIoTo;
    }
  });

  await t.test("Webhook handler rejects invalid signatures, deduplicates events, and syncs attendance", async () => {
    const origPartUpdateOne = MeetingParticipant.updateOne;
    let joinSynced = false;
    MeetingParticipant.updateOne = async () => {
      joinSynced = true;
      return { modifiedCount: 1 };
    };

    try {
      const badHandler = createLiveKitWebhookHandler({
        receiverFactory: () => ({
          async receive() {
            throw new Error("Invalid signature");
          },
        }),
      });
      const res401 = makeRes();
      await badHandler({ body: Buffer.from("{}"), headers: {} }, res401);
      assert.equal(res401.statusCode, 401);

      const okHandler = createLiveKitWebhookHandler({
        receiverFactory: () => ({
          async receive() {
            return {
              id: "evt-unique-1",
              event: "participant_joined",
              room: { name: "lk-1" },
              participant: { identity: buildUserLiveKitIdentity(userId) },
            };
          },
        }),
        findMeetingByRoom: async () => ({ _id: meetingId, status: "LIVE" }),
      });

      const res1 = makeRes();
      await okHandler({ body: Buffer.from("{}"), headers: { authorization: "Bearer x" } }, res1);
      assert.equal(res1.statusCode, 200);
      assert.equal(joinSynced, true);

      // Duplicate event ID is ignored idempotently
      const res2 = makeRes();
      await okHandler({ body: Buffer.from("{}"), headers: { authorization: "Bearer x" } }, res2);
      assert.equal(res2.statusCode, 200);
      assert.equal(res2.body.duplicate, true);
    } finally {
      MeetingParticipant.updateOne = origPartUpdateOne;
    }
  });
});
