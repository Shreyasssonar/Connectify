import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import prisma from "../src/lib/prisma.js";
import { buildDirectConversationKey } from "../src/lib/constants.js";
import {
  blockUser,
  isBidirectionallyBlocked,
  searchUsers,
  unblockUser,
  updateUserDiscoverySettings,
  upsertUserFromClerk,
} from "../src/services/user.service.js";
import {
  findOrCreateDirectConversation,
  getUserConversations,
  requireActiveMembership,
} from "../src/services/conversation.service.js";
import {
  createMessage,
  getPaginatedMessages,
  markMessagesRead,
  pinMessageInConversation,
  searchConversationMessages,
  toggleMessageReaction,
  unpinMessageInConversation,
} from "../src/services/message.service.js";
import {
  createGroupTransaction,
  deactivateGroupTransaction,
  transferGroupOwnership,
} from "../src/services/group.service.js";
import {
  createCallSessionRecord,
  getCallByCallId,
  getCallHistoryForUser,
  updateCallSessionRecord,
} from "../src/services/call.service.js";
import {
  generateGuestInvitationToken,
  issueGuestToken,
  validateGuestSessionFromToken,
} from "../src/lib/guestAuth.js";
import { ensureMeetingLiveKitRoom } from "../src/lib/livekit.js";

const runSuffix = crypto.randomBytes(4).toString("hex");
const createdUserIds = [];

test("Neon PostgreSQL + Prisma Integration Suite", async (t) => {
  let userA;
  let userB;
  let userC;
  let directConv;
  let groupConv;
  let msg1;
  let meeting;

  t.after(async () => {
    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({
        where: { recipientId: { in: createdUserIds } },
      });
      await prisma.callSession.deleteMany({
        where: { callerId: { in: createdUserIds } },
      });
      await prisma.meeting.deleteMany({
        where: { hostId: { in: createdUserIds } },
      });
      await prisma.conversation.deleteMany({
        where: { createdById: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  await t.test("1. User creation, Clerk mapping, username uniqueness, and blocking", async () => {
    userA = await upsertUserFromClerk({
      clerkId: `test_clerk_a_${runSuffix}`,
      email: `alice_${runSuffix}@test.local`,
      fullName: "Alice Integration",
      username: `alice_${runSuffix}`,
    });
    userB = await upsertUserFromClerk({
      clerkId: `test_clerk_b_${runSuffix}`,
      email: `bob_${runSuffix}@test.local`,
      fullName: "Bob Integration",
      username: `bob_${runSuffix}`,
    });
    userC = await upsertUserFromClerk({
      clerkId: `test_clerk_c_${runSuffix}`,
      email: `carol_${runSuffix}@test.local`,
      fullName: "Carol Integration",
      username: `carol_${runSuffix}`,
    });

    createdUserIds.push(userA.id, userB.id, userC.id);

    assert.ok(userA.id);
    assert.equal(userA._id, userA.id);

    await assert.rejects(
      () => updateUserDiscoverySettings(userB.id, { username: userA.username }),
      (err) => err?.code === "P2002",
    );

    await blockUser(userA.id, userC.id);
    assert.equal(await isBidirectionallyBlocked(userA.id, userC.id), true);

    const searchRes = await searchUsers({
      meId: userA.id,
      query: `Integration`,
      page: 1,
      limit: 20,
    });
    const foundIds = searchRes.users.map((u) => u.id);
    assert.ok(foundIds.includes(userB.id));
    assert.ok(!foundIds.includes(userC.id));

    await unblockUser(userA.id, userC.id);
    assert.equal(await isBidirectionallyBlocked(userA.id, userC.id), false);
  });

  await t.test("2. Direct conversation creation & duplicate prevention", async () => {
    const first = await findOrCreateDirectConversation(userA.id, userB.id);
    assert.equal(first.created, true);
    assert.equal(
      first.conversation.directKey,
      buildDirectConversationKey(userA.id, userB.id),
    );

    const second = await findOrCreateDirectConversation(userB.id, userA.id);
    assert.equal(second.created, false);
    assert.equal(second.conversation.id, first.conversation.id);
    directConv = first.conversation;

    const nonMember = await requireActiveMembership(directConv.id, userC.id);
    assert.equal(nonMember.errorStatus, 403);
  });

  await t.test("3. Messaging: create, reply, reactions, receipts, pagination, pins, search", async () => {
    msg1 = await createMessage({
      conversationId: directConv.id,
      senderId: userA.id,
      text: `Hello Bob ${runSuffix}`,
      deliveredUserIds: [userB.id],
    });
    assert.equal(msg1.status, "DELIVERED");

    const reply = await createMessage({
      conversationId: directConv.id,
      senderId: userB.id,
      text: "Hi Alice!",
      replyToId: msg1.id,
    });
    assert.equal(reply.replyTo.id, msg1.id);

    const reactions1 = await toggleMessageReaction(msg1.id, userB.id, "👍");
    assert.equal(reactions1.length, 1);
    const reactions2 = await toggleMessageReaction(msg1.id, userB.id, "👍");
    assert.equal(reactions2.length, 0);

    const readUpdates = await markMessagesRead(directConv.id, userB.id);
    assert.equal(readUpdates.length, 1);
    assert.equal(readUpdates[0].status, "READ");

    const page = await getPaginatedMessages(directConv.id, userA.id, { page: 1, limit: 10 });
    assert.equal(page.messages.length, 2);

    const pinRes = await pinMessageInConversation(directConv.id, msg1.id, userA.id);
    assert.equal(pinRes.pinnedMessages.length, 1);

    const dupPin = await pinMessageInConversation(directConv.id, msg1.id, userA.id);
    assert.equal(dupPin.errorStatus, 409);

    const remainingPins = await unpinMessageInConversation(directConv.id, msg1.id);
    assert.equal(remainingPins.length, 0);

    const search = await searchConversationMessages({
      allowedConversationIds: [directConv.id],
      userId: userA.id,
      queryText: runSuffix,
    });
    assert.equal(search.results.length, 1);

    const convList = await getUserConversations(userA.id);
    assert.ok(convList.some((c) => c.id === directConv.id));
  });

  await t.test("4. Group creation, ownership transfer transaction, and invitations", async () => {
    groupConv = await createGroupTransaction({
      name: `Squad ${runSuffix}`,
      description: "Test group",
      avatar: "",
      creatorId: userA.id,
      otherMemberIds: [userB.id],
    });

    const ownerMem = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: groupConv.id, userId: userA.id } },
    });
    const memberMem = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: groupConv.id, userId: userB.id } },
    });
    assert.equal(ownerMem.role, "OWNER");
    assert.equal(memberMem.role, "MEMBER");

    await transferGroupOwnership({
      ownerMembershipId: ownerMem.id,
      targetMembershipId: memberMem.id,
    });

    const updatedOwner = await prisma.conversationMember.findUnique({ where: { id: memberMem.id } });
    const updatedOldOwner = await prisma.conversationMember.findUnique({ where: { id: ownerMem.id } });
    assert.equal(updatedOwner.role, "OWNER");
    assert.equal(updatedOldOwner.role, "ADMIN");

    const { tokenHash } = generateGuestInvitationToken();
    const inv = await prisma.groupInvitation.create({
      data: {
        conversationId: groupConv.id,
        tokenHash,
        createdById: userB.id,
        expiresAt: new Date(Date.now() + 3600_000),
        maxUses: 1,
      },
    });
    assert.equal(inv.useCount, 0);

    await deactivateGroupTransaction(groupConv.id, userB.id);
    const deactivated = await prisma.conversation.findUnique({ where: { id: groupConv.id } });
    assert.equal(deactivated.isActive, false);
  });

  await t.test("5. Meetings, LiveKit idempotency, guest tokens & revocation", async () => {
    meeting = await prisma.meeting.create({
      data: {
        title: `Sync ${runSuffix}`,
        hostId: userA.id,
        meetingCode: `tst-${runSuffix}-01`,
        meetingLink: `http://localhost:5173/meetings/join/tst-${runSuffix}-01`,
        status: "LIVE",
        participants: {
          create: { userId: userA.id, role: "HOST", status: "JOINED" },
        },
      },
    });

    const room1 = await ensureMeetingLiveKitRoom(meeting);
    const room2 = await ensureMeetingLiveKitRoom(
      await prisma.meeting.findUnique({ where: { id: meeting.id } }),
    );
    assert.equal(room1, room2);

    const guestId = crypto.randomUUID();
    const guest = await prisma.guestParticipant.create({
      data: {
        meetingId: meeting.id,
        guestId,
        displayName: "Guest User",
        status: "ADMITTED",
        tokenVersion: 1,
      },
    });

    const guestToken = issueGuestToken({
      guestId: guest.guestId,
      meetingId: meeting.id,
      tokenVersion: 1,
    });

    const validated = await validateGuestSessionFromToken(guestToken);
    assert.equal(validated.guest.displayName, "Guest User");
    assert.equal(validated.meeting.id, meeting.id);

    // Revoke by incrementing tokenVersion
    await prisma.guestParticipant.update({
      where: { id: guest.id },
      data: { status: "REMOVED", tokenVersion: { increment: 1 } },
    });

    const revoked = await validateGuestSessionFromToken(guestToken);
    assert.equal(revoked.errorStatus, 401);
  });

  await t.test("6. Call sessions & Notifications persistence", async () => {
    const callId = crypto.randomUUID();
    await createCallSessionRecord({
      callId,
      conversationId: directConv.id,
      callerId: userA.id,
      recipientId: userB.id,
      callType: "VIDEO",
      status: "RINGING",
    });

    await updateCallSessionRecord(callId, { status: "ENDED", duration: 42 });
    const fetched = await getCallByCallId(callId);
    assert.equal(fetched.status, "ENDED");
    assert.equal(fetched.duration, 42);

    const history = await getCallHistoryForUser({ userId: userA.id });
    assert.ok(history.calls.some((c) => c.callId === callId));

    const notif = await prisma.notification.create({
      data: {
        recipientId: userB.id,
        actorId: userA.id,
        type: "MESSAGE",
        title: "New message",
        body: "Hello Bob",
        conversationId: directConv.id,
      },
    });
    assert.equal(notif.isRead, false);
  });
});
