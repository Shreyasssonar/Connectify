import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { TrackSource } from "livekit-server-sdk";

import GuestParticipant from "../src/models/guestParticipant.model.js";
import Meeting from "../src/models/meeting.model.js";
import MeetingMessage from "../src/models/meetingMessage.model.js";
import MeetingParticipant from "../src/models/meetingParticipant.model.js";
import { buildPublishSources } from "../src/lib/livekitToken.js";
import {
  admitAllWaitingGuests,
  lockMeeting,
  muteParticipant,
  startGuestScreenShare,
  startUserScreenShare,
  stopUserScreenShare,
  unlockMeeting,
  updateMeetingSettings,
} from "../src/controllers/meetingModeration.controller.js";
import {
  deleteGuestMeetingChat,
  editUserMeetingChat,
  getUserMeetingChat,
  sendGuestMeetingChat,
  sendUserMeetingChat,
} from "../src/controllers/meetingChat.controller.js";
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

test("Phase 9: Screen Share, Lock, Moderation, Waiting Room & Meeting Chat", async (t) => {
  const hostId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();
  const meetingId = new mongoose.Types.ObjectId();
  const msgId = new mongoose.Types.ObjectId();

  await t.test("buildPublishSources includes SCREEN_SHARE only when canShareScreen is true", () => {
    const withShare = buildPublishSources({ canUseMicrophone: true, canUseCamera: true, canShareScreen: true });
    assert.equal(withShare.includes(TrackSource.SCREEN_SHARE), true);

    const withoutShare = buildPublishSources({ canUseMicrophone: true, canUseCamera: true, canShareScreen: false });
    assert.equal(withoutShare.includes(TrackSource.SCREEN_SHARE), false);
  });

  await t.test("Screen share enforces permissions and prevents simultaneous shares atomically", async () => {
    const origMeetingFindById = Meeting.findById;
    const origMeetingFindOneAndUpdate = Meeting.findOneAndUpdate;
    const origMeetingUpdateOne = Meeting.updateOne;
    const origPartFindOne = MeetingParticipant.findOne;
    const origPartFind = MeetingParticipant.find;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });
    MeetingParticipant.find = () => ({ select: () => ({ lean: async () => [{ userId: hostId }] }) });

    const meetingDoc = {
      _id: meetingId,
      status: "LIVE",
      settings: { allowParticipantScreenShare: false, allowSimultaneousScreenShare: false, allowGuestScreenSharing: false },
      activeScreenShare: { identity: null, displayName: "", startedAt: null },
      async save() {
        return this;
      },
    };
    Meeting.findById = async () => meetingDoc;
    Meeting.findOneAndUpdate = async (filter, update) => {
      const orClauses = filter.$or || [];
      const currentId = meetingDoc.activeScreenShare?.identity;
      const allowed =
        orClauses.length === 0 ||
        orClauses.some((c) => c["activeScreenShare.identity"] === currentId);
      if (!allowed) return null;
      meetingDoc.activeScreenShare = update.$set.activeScreenShare;
      return meetingDoc;
    };
    Meeting.updateOne = async (_filter, update) => {
      meetingDoc.activeScreenShare = update.$set.activeScreenShare;
      return { modifiedCount: 1 };
    };

    try {
      // Regular participant denied when allowParticipantScreenShare = false
      MeetingParticipant.findOne = async () => ({ role: "PARTICIPANT", status: "JOINED" });
      const resDenied = makeRes();
      await startUserScreenShare(
        { user: { _id: userId, fullName: "Bob" }, params: { meetingId: String(meetingId) } },
        resDenied,
      );
      assert.equal(resDenied.statusCode, 403);

      // Guest denied when allowGuestScreenSharing = false
      const resGuestDenied = makeRes();
      await startGuestScreenShare(
        {
          guest: { guestId: "g-1", displayName: "Guest", permissions: { canShareScreen: true } },
          meeting: meetingDoc,
        },
        resGuestDenied,
      );
      assert.equal(resGuestDenied.statusCode, 403);

      // Host starts sharing
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      const resHostStart = makeRes();
      await startUserScreenShare(
        { user: { _id: hostId, fullName: "Alice" }, params: { meetingId: String(meetingId) } },
        resHostStart,
      );
      assert.equal(resHostStart.statusCode, 200);
      assert.equal(meetingDoc.activeScreenShare.displayName, "Alice");

      // Another participant (even if allowed) blocked by simultaneous share rule
      meetingDoc.settings.allowParticipantScreenShare = true;
      MeetingParticipant.findOne = async () => ({ role: "PARTICIPANT", status: "JOINED" });
      const resConflict = makeRes();
      await startUserScreenShare(
        { user: { _id: userId, fullName: "Bob" }, params: { meetingId: String(meetingId) } },
        resConflict,
      );
      assert.equal(resConflict.statusCode, 409);

      // Host stops sharing
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      const resStop = makeRes();
      await stopUserScreenShare(
        { user: { _id: hostId, fullName: "Alice" }, params: { meetingId: String(meetingId) } },
        resStop,
      );
      assert.equal(resStop.statusCode, 200);
      assert.equal(meetingDoc.activeScreenShare.identity, null);
    } finally {
      Meeting.findById = origMeetingFindById;
      Meeting.findOneAndUpdate = origMeetingFindOneAndUpdate;
      Meeting.updateOne = origMeetingUpdateOne;
      MeetingParticipant.findOne = origPartFindOne;
      MeetingParticipant.find = origPartFind;
      io.to = origIoTo;
    }
  });

  await t.test("Lock/unlock, co-host moderation permissions, mute RESTRICT, and admit-all work securely", async () => {
    const origMeetingFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;
    const origPartFind = MeetingParticipant.find;
    const origGuestFindOne = GuestParticipant.findOne;
    const origGuestFind = GuestParticipant.find;
    const origGuestCount = GuestParticipant.countDocuments;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });
    MeetingParticipant.find = () => ({ select: () => ({ lean: async () => [{ userId: hostId }] }) });

    const meetingDoc = {
      _id: meetingId,
      status: "LIVE",
      isLocked: false,
      auditLog: [],
      settings: { allowCoHostsToModerate: false, maxGuests: 10 },
      async save() {
        return this;
      },
    };
    Meeting.findById = async () => meetingDoc;

    try {
      // Co-host denied when allowCoHostsToModerate = false
      MeetingParticipant.findOne = async () => ({ role: "CO_HOST", status: "JOINED" });
      const resCohostDenied = makeRes();
      await lockMeeting({ user: { _id: userId }, params: { meetingId: String(meetingId) } }, resCohostDenied);
      assert.equal(resCohostDenied.statusCode, 403);

      // Host locks meeting
      MeetingParticipant.findOne = async () => ({ role: "HOST", status: "JOINED" });
      const resLock = makeRes();
      await lockMeeting({ user: { _id: hostId }, params: { meetingId: String(meetingId) } }, resLock);
      assert.equal(resLock.statusCode, 200);
      assert.equal(meetingDoc.isLocked, true);

      // Admit-all blocked while locked
      const resAdmitLocked = makeRes();
      await admitAllWaitingGuests({ user: { _id: hostId }, params: { meetingId: String(meetingId) } }, resAdmitLocked);
      assert.equal(resAdmitLocked.statusCode, 403);

      // Host unlocks and admits all waiting guests
      await unlockMeeting({ user: { _id: hostId }, params: { meetingId: String(meetingId) } }, makeRes());
      const waiting1 = { guestId: "g-w1", status: "WAITING", permissions: {}, async save() { return this; } };
      GuestParticipant.find = async () => [waiting1];
      GuestParticipant.countDocuments = async () => 0;
      const resAdmitAll = makeRes();
      await admitAllWaitingGuests({ user: { _id: hostId }, params: { meetingId: String(meetingId) } }, resAdmitAll);
      assert.equal(resAdmitAll.statusCode, 200);
      assert.equal(resAdmitAll.body.admittedCount, 1);
      assert.equal(waiting1.status, "ADMITTED");

      // Mute RESTRICT disables guest microphone permission
      const gTarget = {
        guestId: "g-w1",
        permissions: { canUseMicrophone: true, canUseCamera: true },
        async save() {
          return this;
        },
      };
      GuestParticipant.findOne = async () => gTarget;
      const resMute = makeRes();
      await muteParticipant(
        {
          user: { _id: hostId },
          params: { meetingId: String(meetingId), participantId: "g-w1" },
          body: { mode: "RESTRICT", mediaType: "MICROPHONE" },
        },
        resMute,
      );
      assert.equal(resMute.statusCode, 200);
      assert.equal(gTarget.permissions.canUseMicrophone, false);

      // Co-host cannot modify allowCoHostsToModerate
      meetingDoc.settings.allowCoHostsToModerate = true;
      MeetingParticipant.findOne = async () => ({ role: "CO_HOST", status: "JOINED" });
      const resEsc = makeRes();
      await updateMeetingSettings(
        {
          user: { _id: userId },
          params: { meetingId: String(meetingId) },
          body: { allowCoHostsToModerate: false },
        },
        resEsc,
      );
      assert.equal(resEsc.statusCode, 403);
    } finally {
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.findOne = origPartFindOne;
      MeetingParticipant.find = origPartFind;
      GuestParticipant.findOne = origGuestFindOne;
      GuestParticipant.find = origGuestFind;
      GuestParticipant.countDocuments = origGuestCount;
      io.to = origIoTo;
    }
  });

  await t.test("Meeting chat supports USER & GUEST messages, pagination, ownership, and permission checks", async () => {
    const origMeetingFindById = Meeting.findById;
    const origPartFindOne = MeetingParticipant.findOne;
    const origPartFind = MeetingParticipant.find;
    const origMsgCount = MeetingMessage.countDocuments;
    const origMsgFind = MeetingMessage.find;
    const origMsgFindOne = MeetingMessage.findOne;
    const origMsgCreate = MeetingMessage.create;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });
    MeetingParticipant.find = () => ({ select: () => ({ lean: async () => [{ userId: hostId }] }) });

    try {
      // User sends chat message
      Meeting.findById = async () => ({ _id: meetingId, status: "LIVE", settings: { allowParticipantChat: true } });
      MeetingParticipant.findOne = async () => ({ role: "PARTICIPANT", status: "JOINED" });
      MeetingMessage.create = async (doc) => ({ _id: msgId, ...doc, createdAt: new Date() });

      const resSendUser = makeRes();
      await sendUserMeetingChat(
        { user: { _id: userId, fullName: "Bob" }, params: { meetingId: String(meetingId) }, body: { message: "Hello all" } },
        resSendUser,
      );
      assert.equal(resSendUser.statusCode, 201);
      assert.equal(resSendUser.body.senderType, "USER");

      // Guest denied when allowGuestChat = false
      const resGuestDenied = makeRes();
      await sendGuestMeetingChat(
        {
          guest: { guestId: "g-1", displayName: "Guest", status: "ADMITTED", permissions: { canChat: false } },
          meeting: { _id: meetingId, status: "LIVE", settings: { allowGuestChat: false } },
          body: { message: "Hi" },
        },
        resGuestDenied,
      );
      assert.equal(resGuestDenied.statusCode, 403);

      // Guest sends chat message when allowed
      const resGuestOk = makeRes();
      await sendGuestMeetingChat(
        {
          guest: { guestId: "g-1", displayName: "Guest", status: "ADMITTED", permissions: { canChat: true } },
          meeting: { _id: meetingId, status: "LIVE", settings: { allowGuestChat: true } },
          body: { message: "Hi from guest!" },
        },
        resGuestOk,
      );
      assert.equal(resGuestOk.statusCode, 201);
      assert.equal(resGuestOk.body.senderType, "GUEST");

      // User cannot edit another user's message
      MeetingMessage.findOne = async () => ({ _id: msgId, senderType: "GUEST", senderId: "g-1", message: "Hi" });
      const resEditDenied = makeRes();
      await editUserMeetingChat(
        { user: { _id: userId }, params: { meetingId: String(meetingId), messageId: String(msgId) }, body: { message: "Hack" } },
        resEditDenied,
      );
      assert.equal(resEditDenied.statusCode, 403);

      // Guest can delete own message
      const guestMsg = {
        _id: msgId,
        senderType: "GUEST",
        senderId: "g-1",
        deletedAt: null,
        async save() {
          return this;
        },
      };
      MeetingMessage.findOne = async () => guestMsg;
      const resDelGuest = makeRes();
      await deleteGuestMeetingChat(
        { guest: { guestId: "g-1" }, meeting: { _id: meetingId }, params: { messageId: String(msgId) } },
        resDelGuest,
      );
      assert.equal(resDelGuest.statusCode, 200);
      assert.ok(guestMsg.deletedAt);

      // Paginated chat retrieval
      MeetingParticipant.findOne = () => ({ lean: async () => ({ role: "PARTICIPANT", status: "JOINED" }) });
      MeetingMessage.countDocuments = async () => 1;
      MeetingMessage.find = () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: async () => [{ _id: msgId, message: "Hello all" }],
            }),
          }),
        }),
      });
      const resGet = makeRes();
      await getUserMeetingChat(
        { user: { _id: userId }, params: { meetingId: String(meetingId) }, query: { page: "1", limit: "30" } },
        resGet,
      );
      assert.equal(resGet.statusCode, 200);
      assert.equal(resGet.body.messages.length, 1);
      assert.equal(resGet.body.pagination.total, 1);
    } finally {
      Meeting.findById = origMeetingFindById;
      MeetingParticipant.findOne = origPartFindOne;
      MeetingParticipant.find = origPartFind;
      MeetingMessage.countDocuments = origMsgCount;
      MeetingMessage.find = origMsgFind;
      MeetingMessage.findOne = origMsgFindOne;
      MeetingMessage.create = origMsgCreate;
      io.to = origIoTo;
    }
  });
});
