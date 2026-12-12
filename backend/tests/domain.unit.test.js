import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { TrackSource } from "livekit-server-sdk";
import { buildIceServers } from "../src/controllers/call.controller.js";
import { buildDirectConversationKey } from "../src/lib/constants.js";
import { isValidId } from "../src/lib/id.js";
import {
  canAddMembers,
  canCreateInvitations,
  canEditGroupInfo,
  canPinMessagesInGroup,
  canRemoveMembers,
  canSendMessagesInGroup,
  generateInvitationToken,
  hashInvitationToken,
} from "../src/lib/groupPermissions.js";
import {
  computeEffectiveGuestPermissions,
  issueGuestToken,
  verifyGuestToken,
} from "../src/lib/guestAuth.js";
import {
  buildGuestLiveKitIdentity,
  buildPublishSources,
  buildUserLiveKitIdentity,
  createLiveKitParticipantToken,
} from "../src/lib/livekitToken.js";
import { toLiveKitHttpUrl } from "../src/lib/livekit.js";
import {
  generateMeetingCode,
  isValidIanaTimezone,
  parseMeetingSchedule,
  zonedDateTimeToUtc,
} from "../src/lib/meetingHelpers.js";

test("Domain Unit Tests (PostgreSQL + Prisma Stack)", async (t) => {
  await t.test("isValidId validates UUIDs and rejects ObjectIds/invalid strings", () => {
    assert.equal(isValidId(crypto.randomUUID()), true);
    assert.equal(isValidId("507f1f77bcf86cd799439011"), false);
    assert.equal(isValidId("not-a-uuid"), false);
  });

  await t.test("buildDirectConversationKey produces canonical order", () => {
    const a = "11111111-1111-4111-8111-111111111111";
    const b = "22222222-2222-4222-8222-222222222222";
    assert.equal(buildDirectConversationKey(a, b), buildDirectConversationKey(b, a));
  });

  await t.test("buildIceServers generates HMAC TURN credentials without exposing secret", () => {
    process.env.TURN_SERVER_URL = "turn:turn.example.com:3478";
    process.env.TURN_SECRET = "super_secret_turn_key";
    const servers = buildIceServers("user-123");
    assert.equal(servers.length, 2);
    assert.ok(servers[1].username.includes(":user-123"));
    assert.ok(servers[1].credential);
    assert.ok(!JSON.stringify(servers).includes("super_secret_turn_key"));
  });

  await t.test("Group permission helpers enforce OWNER/ADMIN/MEMBER rules", () => {
    const group = {
      type: "GROUP",
      settings: {
        allowMemberMessages: false,
        allowMemberInvites: false,
        whoCanEditInfo: "ADMINS",
        whoCanAddMembers: "OWNER_ONLY",
        whoCanRemoveMembers: "ADMINS",
        whoCanPinMessages: "ADMINS",
      },
    };
    const owner = { isActive: true, role: "OWNER" };
    const admin = { isActive: true, role: "ADMIN" };
    const member = { isActive: true, role: "MEMBER" };

    assert.equal(canEditGroupInfo(group, owner), true);
    assert.equal(canEditGroupInfo(group, admin), true);
    assert.equal(canEditGroupInfo(group, member), false);
    assert.equal(canAddMembers(group, admin), false);
    assert.equal(canAddMembers(group, owner), true);
    assert.equal(canSendMessagesInGroup(group, member), false);
    assert.equal(canSendMessagesInGroup(group, admin), true);
    assert.equal(canRemoveMembers(group, admin, owner), false);
    assert.equal(canRemoveMembers(group, admin, member), true);
    assert.equal(canPinMessagesInGroup(group, member), false);
    assert.equal(canCreateInvitations(group, member), false);

    const { rawToken, tokenHash } = generateInvitationToken();
    assert.equal(hashInvitationToken(rawToken), tokenHash);
  });

  await t.test("Guest token signing, verification, and effective permissions", () => {
    const meetingId = crypto.randomUUID();
    const guestId = crypto.randomUUID();
    const token = issueGuestToken({ guestId, meetingId, tokenVersion: 2 });
    const payload = verifyGuestToken(token);
    assert.equal(payload.guestId, guestId);
    assert.equal(payload.meetingId, meetingId);
    assert.equal(payload.tokenVersion, 2);
    assert.equal(verifyGuestToken(`${token}tampered`), null);

    const perms = computeEffectiveGuestPermissions(
      { settings: { allowGuestChat: true, allowGuestMicrophone: false, allowGuestScreenSharing: false } },
      { permissions: { canChat: true, canUseMicrophone: true, canShareScreen: true } },
    );
    assert.equal(perms.canChat, true);
    assert.equal(perms.canUseMicrophone, false);
    assert.equal(perms.canShareScreen, false);
  });

  await t.test("LiveKit helpers & token generation", async () => {
    assert.equal(toLiveKitHttpUrl("wss://lk.example.com"), "https://lk.example.com");
    assert.equal(buildUserLiveKitIdentity("u1"), "user:u1");
    assert.equal(buildGuestLiveKitIdentity("g1"), "guest:g1");
    assert.deepEqual(buildPublishSources({ canUseMicrophone: true, canUseCamera: false, canShareScreen: false }), [TrackSource.MICROPHONE]);

    process.env.LIVEKIT_URL = "wss://lk.example.com";
    process.env.LIVEKIT_API_KEY = "devkey";
    process.env.LIVEKIT_API_SECRET = "devsecret_123456789012345678901234567890";
    const jwt = await createLiveKitParticipantToken({
      roomName: "lk-room-1",
      identity: "user:u1",
      name: "Alice",
      role: "HOST",
      isGuest: false,
      permissions: { canUseMicrophone: true, canUseCamera: true, canShareScreen: true, canChat: true },
    });
    assert.equal(typeof jwt, "string");
    assert.equal(jwt.split(".").length, 3);
  });

  await t.test("Meeting helpers & timezone validation", () => {
    const code = generateMeetingCode();
    assert.match(code, /^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
    assert.equal(isValidIanaTimezone("Asia/Kolkata"), true);
    assert.equal(isValidIanaTimezone("Invalid/Zone"), false);

    const utcEdt = zonedDateTimeToUtc("2026-07-01", "10:00", "America/New_York");
    assert.equal(utcEdt.toISOString(), "2026-07-01T14:00:00.000Z");

    const past = parseMeetingSchedule({
      date: "2020-01-01",
      startTime: "10:00",
      endTime: "11:00",
      timezone: "UTC",
    });
    assert.match(past.error, /past/i);
  });
});
