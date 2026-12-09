import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Conversation from "../src/models/conversation.model.js";
import ConversationMember from "../src/models/conversationMember.model.js";
import GroupInvitation from "../src/models/groupInvitation.model.js";
import GroupJoinRequest from "../src/models/groupJoinRequest.model.js";
import Message from "../src/models/message.model.js";
import User from "../src/models/user.model.js";
import {
  canAddMembers,
  canEditGroupInfo,
  canRemoveMembers,
  canSendMessagesInGroup,
  generateInvitationToken,
  hashInvitationToken,
} from "../src/lib/groupPermissions.js";
import {
  addGroupMembers,
  createGroup,
  deleteGroup,
  leaveGroup,
  removeGroupMember,
  transferOwnership,
  updateGroup,
  updateMemberRole,
} from "../src/controllers/group.controller.js";
import {
  createGroupInvitation,
  joinGroupViaInvitation,
  reviewJoinRequest,
} from "../src/controllers/groupInvitation.controller.js";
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

test("Phase 4: Group Permissions Helpers", () => {
  const conv = {
    type: "GROUP",
    settings: {
      allowMemberMessages: false,
      whoCanEditInfo: "ADMINS",
      whoCanAddMembers: "OWNER_ONLY",
      whoCanRemoveMembers: "ADMINS",
    },
  };

  const owner = { role: "OWNER", isActive: true };
  const admin = { role: "ADMIN", isActive: true };
  const member = { role: "MEMBER", isActive: true };

  assert.equal(canEditGroupInfo(conv, admin), true);
  assert.equal(canEditGroupInfo(conv, member), false);
  assert.equal(canAddMembers(conv, owner), true);
  assert.equal(canAddMembers(conv, admin), false);
  assert.equal(canSendMessagesInGroup(conv, admin), true);
  assert.equal(canSendMessagesInGroup(conv, member), false);
  assert.equal(canRemoveMembers(conv, admin, owner), false);
  assert.equal(canRemoveMembers(conv, admin, member), true);
  assert.equal(canRemoveMembers(conv, owner, admin), true);
});

test("Phase 4: Group Lifecycle, Roles, Ownership, Invitations & Join Requests", async (t) => {
  const ownerId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const memberId = new mongoose.Types.ObjectId();
  const outsiderId = new mongoose.Types.ObjectId();
  const groupId = new mongoose.Types.ObjectId();

  await t.test("createGroup sets creator as OWNER, deduplicates members, and creates SYSTEM message", async () => {
    const origUserFind = User.find;
    const origConvCreate = Conversation.create;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberInsertMany = ConversationMember.insertMany;
    const origMemberFind = ConversationMember.find;
    const origMsgCreate = Message.create;
    const origIoTo = io.to;

    let insertedMembers = [];
    let createdSystemMsg = null;

    User.find = () => ({ select: () => ({ lean: async () => [{ _id: memberId }] }) });
    Conversation.create = async (doc) => ({ _id: groupId, ...doc, toObject() { return this; } });
    Conversation.updateOne = async () => ({ modifiedCount: 1 });
    ConversationMember.insertMany = async (docs) => {
      insertedMembers = docs;
      return docs;
    };
    ConversationMember.find = (q) => {
      if (q && q.userId === undefined && Object.keys(q).length === 2) {
        return {
          populate: () => ({
            lean: async () => insertedMembers.map((m) => ({ ...m, userId: { _id: m.userId, fullName: "User" } })),
          }),
          select: () => ({ lean: async () => insertedMembers }),
        };
      }
      return { select: () => ({ lean: async () => insertedMembers }) };
    };
    Message.create = async (doc) => {
      createdSystemMsg = { _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() };
      return createdSystemMsg;
    };
    io.to = () => ({ emit: () => {} });

    try {
      const res = makeRes();
      await createGroup(
        {
          user: { _id: ownerId, fullName: "Alice" },
          body: {
            name: "Core Team",
            memberIds: [String(ownerId), String(memberId), String(memberId)],
          },
        },
        res,
      );

      assert.equal(res.statusCode, 201);
      assert.equal(insertedMembers.length, 2);
      assert.equal(insertedMembers.find((m) => String(m.userId) === String(ownerId)).role, "OWNER");
      assert.equal(insertedMembers.find((m) => String(m.userId) === String(memberId)).role, "MEMBER");
      assert.equal(createdSystemMsg.messageType, "SYSTEM");
      assert.equal(createdSystemMsg.systemData.event, "GROUP_CREATED");
    } finally {
      User.find = origUserFind;
      Conversation.create = origConvCreate;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.insertMany = origMemberInsertMany;
      ConversationMember.find = origMemberFind;
      Message.create = origMsgCreate;
      io.to = origIoTo;
    }
  });

  await t.test("addGroupMembers, removeGroupMember, and updateMemberRole enforce permissions", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origIoTo = io.to;

    Conversation.findOne = async () => ({
      _id: groupId,
      type: "GROUP",
      isActive: true,
      settings: { whoCanAddMembers: "ADMINS", whoCanRemoveMembers: "ADMINS" },
    });
    io.to = () => ({ emit: () => {} });

    try {
      // Plain MEMBER cannot add members
      ConversationMember.findOne = async () => ({ conversationId: groupId, userId: memberId, role: "MEMBER", isActive: true });
      const resAddDenied = makeRes();
      await addGroupMembers(
        { user: { _id: memberId }, params: { groupId: String(groupId) }, body: { userIds: [String(outsiderId)] } },
        resAddDenied,
      );
      assert.equal(resAddDenied.statusCode, 403);

      // ADMIN cannot promote/demote roles (OWNER only)
      ConversationMember.findOne = async () => ({ conversationId: groupId, userId: adminId, role: "ADMIN", isActive: true });
      const resRoleDenied = makeRes();
      await updateMemberRole(
        { user: { _id: adminId }, params: { groupId: String(groupId), userId: String(memberId) }, body: { role: "ADMIN" } },
        resRoleDenied,
      );
      assert.equal(resRoleDenied.statusCode, 403);

      // ADMIN cannot remove OWNER
      ConversationMember.findOne = async ({ userId }) =>
        String(userId) === String(adminId)
          ? { conversationId: groupId, userId: adminId, role: "ADMIN", isActive: true }
          : { conversationId: groupId, userId: ownerId, role: "OWNER", isActive: true };
      const resRemoveOwner = makeRes();
      await removeGroupMember(
        { user: { _id: adminId }, params: { groupId: String(groupId), userId: String(ownerId) } },
        resRemoveOwner,
      );
      assert.equal(resRemoveOwner.statusCode, 403);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      io.to = origIoTo;
    }
  });

  await t.test("leaveGroup blocks OWNER until ownership is transferred, and transferOwnership swaps roles", async () => {
    const origConvFindOne = Conversation.findOne;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMemberFind = ConversationMember.find;
    const origUserFindById = User.findById;
    const origMsgCreate = Message.create;
    const origStartSession = mongoose.startSession;
    const origIoTo = io.to;

    const ownerMem = { _id: new mongoose.Types.ObjectId(), conversationId: groupId, userId: ownerId, role: "OWNER", isActive: true };
    const memberMem = { _id: new mongoose.Types.ObjectId(), conversationId: groupId, userId: memberId, role: "MEMBER", isActive: true };

    Conversation.findOne = async () => ({ _id: groupId, type: "GROUP", isActive: true, toObject() { return this; } });
    Conversation.updateOne = async () => ({ modifiedCount: 1 });
    ConversationMember.findOne = async ({ userId }) =>
      String(userId) === String(ownerId) ? ownerMem : memberMem;

    const roleUpdates = [];
    ConversationMember.updateOne = async (filter, update) => {
      roleUpdates.push({ filter, update });
      return { modifiedCount: 1 };
    };
    ConversationMember.find = () => ({
      populate: () => ({ lean: async () => [] }),
      select: () => ({ lean: async () => [] }),
    });
    User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: "Bob" }) }) });
    Message.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() });
    mongoose.startSession = async () => ({
      async withTransaction(fn) {
        await fn();
      },
      async endSession() {},
    });
    io.to = () => ({ emit: () => {} });

    try {
      // Owner cannot leave directly
      const resLeave = makeRes();
      await leaveGroup({ user: { _id: ownerId }, params: { groupId: String(groupId) } }, resLeave);
      assert.equal(resLeave.statusCode, 400);

      // Owner transfers ownership to member
      const resTransfer = makeRes();
      await transferOwnership(
        { user: { _id: ownerId, fullName: "Alice" }, params: { groupId: String(groupId) }, body: { newOwnerId: String(memberId) } },
        resTransfer,
      );
      assert.equal(resTransfer.statusCode, 200);
      assert.equal(roleUpdates[0].update.$set.role, "ADMIN");
      assert.equal(roleUpdates[1].update.$set.role, "OWNER");
    } finally {
      Conversation.findOne = origConvFindOne;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.updateOne = origMemberUpdateOne;
      ConversationMember.find = origMemberFind;
      User.findById = origUserFindById;
      Message.create = origMsgCreate;
      mongoose.startSession = origStartSession;
      io.to = origIoTo;
    }
  });

  await t.test("deleteGroup allows only OWNER and soft-deactivates", async () => {
    const origConvFindOne = Conversation.findOne;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMemberUpdateMany = ConversationMember.updateMany;
    const origInvUpdateMany = GroupInvitation.updateMany;
    const origIoTo = io.to;

    let deactivated = false;
    Conversation.findOne = async () => ({ _id: groupId, type: "GROUP", isActive: true });
    Conversation.updateOne = async () => {
      deactivated = true;
      return { modifiedCount: 1 };
    };
    ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: ownerId }] }) });
    ConversationMember.updateMany = async () => ({ modifiedCount: 1 });
    GroupInvitation.updateMany = async () => ({ modifiedCount: 0 });
    io.to = () => ({ emit: () => {} });

    try {
      ConversationMember.findOne = async () => ({ role: "ADMIN", isActive: true });
      const resDenied = makeRes();
      await deleteGroup({ user: { _id: adminId }, params: { groupId: String(groupId) } }, resDenied);
      assert.equal(resDenied.statusCode, 403);
      assert.equal(deactivated, false);

      ConversationMember.findOne = async () => ({ role: "OWNER", isActive: true });
      const resOk = makeRes();
      await deleteGroup({ user: { _id: ownerId }, params: { groupId: String(groupId) } }, resOk);
      assert.equal(resOk.statusCode, 200);
      assert.equal(deactivated, true);
    } finally {
      Conversation.findOne = origConvFindOne;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      ConversationMember.updateMany = origMemberUpdateMany;
      GroupInvitation.updateMany = origInvUpdateMany;
      io.to = origIoTo;
    }
  });

  await t.test("invitations hash tokens, enforce expiry/revocation/maxUses, and join requests approve/reject", async () => {
    const { rawToken, tokenHash } = generateInvitationToken();
    assert.notEqual(rawToken, tokenHash);
    assert.equal(hashInvitationToken(rawToken), tokenHash);

    const origConvFindOne = Conversation.findOne;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberCount = ConversationMember.countDocuments;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMemberFind = ConversationMember.find;
    const origInvCreate = GroupInvitation.create;
    const origInvFindOne = GroupInvitation.findOne;
    const origInvUpdateOne = GroupInvitation.updateOne;
    const origReqFindOne = GroupJoinRequest.findOne;
    const origUserFindById = User.findById;
    const origMsgCreate = Message.create;
    const origIoTo = io.to;

    io.to = () => ({ emit: () => {} });

    try {
      // Create invitation stores hash, not rawToken
      let savedHash = null;
      Conversation.findOne = async () => ({ _id: groupId, type: "GROUP", isActive: true, settings: {} });
      ConversationMember.findOne = async () => ({ role: "OWNER", isActive: true });
      ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: ownerId }] }) });
      GroupInvitation.create = async (doc) => {
        savedHash = doc.tokenHash;
        return { _id: new mongoose.Types.ObjectId(), ...doc, useCount: 0, isRevoked: false, createdAt: new Date() };
      };

      const resCreate = makeRes();
      await createGroupInvitation(
        { user: { _id: ownerId }, params: { groupId: String(groupId) }, body: { maxUses: 1 } },
        resCreate,
      );
      assert.equal(resCreate.statusCode, 201);
      assert.ok(resCreate.body.token);
      assert.equal(savedHash, hashInvitationToken(resCreate.body.token));

      // Expired invitation returns 410
      GroupInvitation.findOne = async () => ({
        _id: new mongoose.Types.ObjectId(),
        conversationId: groupId,
        isRevoked: false,
        expiresAt: new Date(Date.now() - 1000),
        maxUses: null,
        useCount: 0,
      });
      const resExpired = makeRes();
      await joinGroupViaInvitation(
        { user: { _id: outsiderId }, params: { token: rawToken } },
        resExpired,
      );
      assert.equal(resExpired.statusCode, 410);

      // Max uses reached returns 410
      GroupInvitation.findOne = async () => ({
        _id: new mongoose.Types.ObjectId(),
        conversationId: groupId,
        isRevoked: false,
        expiresAt: new Date(Date.now() + 60_000),
        maxUses: 2,
        useCount: 2,
      });
      const resMax = makeRes();
      await joinGroupViaInvitation(
        { user: { _id: outsiderId }, params: { token: rawToken } },
        resMax,
      );
      assert.equal(resMax.statusCode, 410);

      // Approve join request adds member & creates SYSTEM message
      const reqDoc = {
        _id: new mongoose.Types.ObjectId(),
        conversationId: groupId,
        userId: outsiderId,
        status: "PENDING",
        expiresAt: new Date(Date.now() + 60_000),
        async save() {
          return this;
        },
      };
      Conversation.findOne = async () => ({ _id: groupId, type: "GROUP", isActive: true, toObject() { return this; } });
      Conversation.updateOne = async () => ({ modifiedCount: 1 });
      ConversationMember.findOne = async () => ({ role: "ADMIN", isActive: true });
      ConversationMember.countDocuments = async () => 2;
      ConversationMember.updateOne = async () => ({ upsertedCount: 1 });
      ConversationMember.find = () => ({
        populate: () => ({ lean: async () => [] }),
        select: () => ({ lean: async () => [] }),
      });
      GroupJoinRequest.findOne = async () => reqDoc;
      GroupInvitation.updateOne = async () => ({ modifiedCount: 1 });
      User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: "Charlie" }) }) });
      Message.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() });

      const resApprove = makeRes();
      await reviewJoinRequest(
        {
          user: { _id: adminId },
          params: { groupId: String(groupId), requestId: String(reqDoc._id) },
          body: { action: "APPROVE" },
        },
        resApprove,
      );
      assert.equal(resApprove.statusCode, 200);
      assert.equal(reqDoc.status, "APPROVED");
    } finally {
      Conversation.findOne = origConvFindOne;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.countDocuments = origMemberCount;
      ConversationMember.updateOne = origMemberUpdateOne;
      ConversationMember.find = origMemberFind;
      GroupInvitation.create = origInvCreate;
      GroupInvitation.findOne = origInvFindOne;
      GroupInvitation.updateOne = origInvUpdateOne;
      GroupJoinRequest.findOne = origReqFindOne;
      User.findById = origUserFindById;
      Message.create = origMsgCreate;
      io.to = origIoTo;
    }
  });

  await t.test("updateGroup enforces info/settings permissions", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    Conversation.findOne = async () => ({
      _id: groupId,
      type: "GROUP",
      isActive: true,
      settings: { whoCanEditInfo: "OWNER_ONLY" },
    });
    ConversationMember.findOne = async () => ({ role: "MEMBER", isActive: true });

    try {
      const res = makeRes();
      await updateGroup(
        { user: { _id: memberId }, params: { groupId: String(groupId) }, body: { name: "New" } },
        res,
      );
      assert.equal(res.statusCode, 403);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
    }
  });
});
