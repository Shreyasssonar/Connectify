import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Conversation, { buildDirectConversationKey } from "../src/models/conversation.model.js";
import ConversationMember from "../src/models/conversationMember.model.js";
import Message from "../src/models/message.model.js";
import User from "../src/models/user.model.js";
import {
  createOrGetDirectConversation,
  getConversationById,
  getConversationMessages,
  sendConversationMessage,
} from "../src/controllers/conversation.controller.js";
import { migrateDirectMessages } from "../src/scripts/migrateDirectMessages.js";
import { io, getUserRoom } from "../src/lib/socket.js";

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

test("Models & Direct Key", async (t) => {
  await t.test("buildDirectConversationKey produces canonical order regardless of argument order", () => {
    const idA = "65f000000000000000000001";
    const idB = "65f000000000000000000002";
    assert.equal(buildDirectConversationKey(idA, idB), `${idA}:${idB}`);
    assert.equal(buildDirectConversationKey(idB, idA), `${idA}:${idB}`);
  });

  await t.test("Message schema requires conversationId and does not require receiverId", () => {
    const msgMissingConv = new Message({
      senderId: new mongoose.Types.ObjectId(),
      text: "hello",
    });
    const err1 = msgMissingConv.validateSync();
    assert.ok(err1?.errors?.conversationId);

    const validMsg = new Message({
      conversationId: new mongoose.Types.ObjectId(),
      senderId: new mongoose.Types.ObjectId(),
      text: "hello",
    });
    const err2 = validMsg.validateSync();
    assert.equal(err2, undefined);
  });

  await t.test("Conversation schema supports DIRECT and GROUP types", () => {
    const creator = new mongoose.Types.ObjectId();
    const direct = new Conversation({ type: "DIRECT", createdBy: creator });
    const group = new Conversation({ type: "GROUP", name: "Engineering", createdBy: creator });

    assert.equal(direct.validateSync(), undefined);
    assert.equal(group.validateSync(), undefined);
  });
});

test("Conversation APIs & Membership Enforcement", async (t) => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();
  const userC = new mongoose.Types.ObjectId();
  const convId = new mongoose.Types.ObjectId();

  await t.test("createOrGetDirectConversation rejects self-chat and invalid IDs", async () => {
    const resInvalid = makeRes();
    await createOrGetDirectConversation(
      { user: { _id: userA }, params: { userId: "not-an-object-id" } },
      resInvalid,
    );
    assert.equal(resInvalid.statusCode, 400);

    const resSelf = makeRes();
    await createOrGetDirectConversation(
      { user: { _id: userA }, params: { userId: String(userA) } },
      resSelf,
    );
    assert.equal(resSelf.statusCode, 400);
  });

  await t.test("getConversationById denies non-members with 403", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;

    Conversation.findOne = async () => ({ _id: convId, type: "GROUP", isActive: true });
    ConversationMember.findOne = async () => null;

    try {
      const res = makeRes();
      await getConversationById(
        { user: { _id: userC }, params: { conversationId: String(convId) } },
        res,
      );
      assert.equal(res.statusCode, 403);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
    }
  });

  await t.test("getConversationMessages returns paginated chronological messages and updates lastReadAt", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMsgCount = Message.countDocuments;
    const origMsgFind = Message.find;

    let readUpdated = false;
    Conversation.findOne = async () => ({ _id: convId, type: "DIRECT", isActive: true });
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, isActive: true });
    ConversationMember.updateOne = async () => {
      readUpdated = true;
      return { modifiedCount: 1 };
    };
    Message.countDocuments = async () => 5;
    Message.find = (query) => {
      if (query && "readBy.userId" in query) {
        return {
          select: () => ({
            lean: async () => [],
          }),
        };
      }
      return {
        populate: () => ({
          sort: () => ({
            skip: () => ({
              limit: () => ({
                lean: async () => [
                  { _id: "m5", text: "msg 5" },
                  { _id: "m4", text: "msg 4" },
                ],
              }),
            }),
          }),
        }),
      };
    };

    try {
      const res = makeRes();
      await getConversationMessages(
        {
          user: { _id: userA },
          params: { conversationId: String(convId) },
          query: { page: "1", limit: "2" },
        },
        res,
      );

      assert.equal(res.statusCode, 200);
      assert.deepEqual(
        res.body.messages.map((m) => m._id),
        ["m4", "m5"],
      );
      assert.deepEqual(res.body.pagination, {
        page: 1,
        limit: 2,
        total: 5,
        hasMore: true,
      });
      assert.equal(readUpdated, true);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.updateOne = origMemberUpdateOne;
      Message.countDocuments = origMsgCount;
      Message.find = origMsgFind;
    }
  });

  await t.test("sendConversationMessage emits to all active member rooms and excludes sender socket", async () => {
    const origConvFindOne = Conversation.findOne;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMsgCreate = Message.create;
    const origMsgFindById = Message.findById;
    const origIoTo = io.to;

    const emitted = [];

    Conversation.findOne = async () => ({ _id: convId, type: "GROUP", isActive: true });
    Conversation.updateOne = async () => ({ modifiedCount: 1 });
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, isActive: true });
    ConversationMember.find = () => ({
      select: () => ({
        lean: async () => [{ userId: userA }, { userId: userB }, { userId: userC }],
      }),
    });
    ConversationMember.updateOne = async () => ({ modifiedCount: 1 });
    Message.create = async (doc) => ({
      _id: "new-msg-1",
      ...doc,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    });
    Message.findById = () => ({
      populate: () => ({
        lean: async () => ({
          _id: "new-msg-1",
          conversationId: convId,
          senderId: userA,
          text: "Hello group",
          messageType: "TEXT",
          createdAt: new Date("2026-01-01T00:00:00Z"),
        }),
      }),
    });
    io.to = (rooms) => ({
      except: (socketId) => ({
        emit: (event, payload) => {
          emitted.push({ rooms, except: socketId, event, payload });
        },
      }),
      emit: (event, payload) => {
        emitted.push({ rooms, except: null, event, payload });
      },
    });

    try {
      const res = makeRes();
      await sendConversationMessage(
        {
          user: { _id: userA },
          params: { conversationId: String(convId) },
          body: { text: "Hello group" },
          headers: { "x-socket-id": "sock-sender-1" },
        },
        res,
      );

      assert.equal(res.statusCode, 201);
      assert.equal(res.body.text, "Hello group");
      assert.equal(res.body.messageType, "TEXT");
      assert.equal(emitted.length, 2);
      assert.deepEqual(emitted[0].rooms, [
        getUserRoom(userA),
        getUserRoom(userB),
        getUserRoom(userC),
      ]);
      assert.equal(emitted[0].except, "sock-sender-1");
      assert.equal(emitted[0].event, "newMessage");
      assert.equal(emitted[1].event, "typing:stop");
    } finally {
      Conversation.findOne = origConvFindOne;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      ConversationMember.updateOne = origMemberUpdateOne;
      Message.create = origMsgCreate;
      Message.findById = origMsgFindById;
      io.to = origIoTo;
    }
  });

  await t.test("createOrGetDirectConversation prevents duplicate direct conversations", async () => {
    const origUserFindById = User.findById;
    const origConvFindOne = Conversation.findOne;
    const origConvCreate = Conversation.create;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMemberFind = ConversationMember.find;

    const existingConv = {
      _id: convId,
      type: "DIRECT",
      directKey: buildDirectConversationKey(userA, userB),
      toObject() {
        return { _id: convId, type: "DIRECT", directKey: this.directKey };
      },
    };

    let createCalled = 0;
    User.findById = () => ({ select: async () => ({ _id: userB }) });
    Conversation.findOne = () => ({
      populate: async () => existingConv,
    });
    Conversation.create = async () => {
      createCalled += 1;
      return existingConv;
    };
    ConversationMember.updateOne = async () => ({ upsertedCount: 0 });
    ConversationMember.find = () => ({
      populate: async () => [
        { userId: { _id: userA, fullName: "Alice" }, role: "MEMBER" },
        { userId: { _id: userB, fullName: "Bob" }, role: "MEMBER" },
      ],
    });

    try {
      const res = makeRes();
      await createOrGetDirectConversation(
        { user: { _id: userA }, params: { userId: String(userB) } },
        res,
      );

      assert.equal(res.statusCode, 200);
      assert.equal(createCalled, 0);
      assert.equal(String(res.body._id), String(convId));
      assert.equal(res.body.members.length, 2);
    } finally {
      User.findById = origUserFindById;
      Conversation.findOne = origConvFindOne;
      Conversation.create = origConvCreate;
      ConversationMember.updateOne = origMemberUpdateOne;
      ConversationMember.find = origMemberFind;
    }
  });
});

test("Direct Message Migration Script", async (t) => {
  await t.test("migrateDirectMessages supports dry-run and idempotent execution", async () => {
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();
    const msg1Id = new mongoose.Types.ObjectId();
    const msg2Id = new mongoose.Types.ObjectId();

    const store = {
      messages: [
        {
          _id: msg1Id,
          senderId: userA,
          receiverId: userB,
          text: "Hi",
          createdAt: new Date("2026-01-01T10:00:00Z"),
        },
        {
          _id: msg2Id,
          senderId: userB,
          receiverId: userA,
          image: "https://example.com/img.png",
          createdAt: new Date("2026-01-01T10:01:00Z"),
        },
      ],
      conversations: [],
      members: [],
    };

    const origMsgFind = Message.collection.find;
    const origMsgBulkWrite = Message.collection.bulkWrite;
    const origConvFindOne = Conversation.findOne;
    const origConvCreate = Conversation.create;
    const origConvUpdateOne = Conversation.updateOne;
    const origMemberUpdateOne = ConversationMember.updateOne;

    Message.collection.find = () => ({
      sort: () => ({
        toArray: async () => store.messages.filter((m) => !m.conversationId),
      }),
    });
    Message.collection.bulkWrite = async (ops) => {
      let modifiedCount = 0;
      for (const op of ops) {
        const msg = store.messages.find((m) => String(m._id) === String(op.updateOne.filter._id));
        if (msg) {
          Object.assign(msg, op.updateOne.update.$set);
          modifiedCount += 1;
        }
      }
      return { modifiedCount };
    };
    Conversation.findOne = async ({ directKey }) =>
      store.conversations.find((c) => c.directKey === directKey) || null;
    Conversation.create = async (doc) => {
      const created = { _id: new mongoose.Types.ObjectId(), ...doc };
      store.conversations.push(created);
      return created;
    };
    Conversation.updateOne = async () => ({ modifiedCount: 1 });
    ConversationMember.updateOne = async ({ conversationId, userId }) => {
      const exists = store.members.some(
        (m) => String(m.conversationId) === String(conversationId) && String(m.userId) === String(userId),
      );
      if (!exists) {
        store.members.push({ conversationId, userId });
        return { upsertedCount: 1 };
      }
      return { upsertedCount: 0 };
    };

    const silentLogger = { log: () => {} };

    try {
      const drySummary = await migrateDirectMessages({ dryRun: true, logger: silentLogger });
      assert.equal(drySummary.legacyMessagesFound, 2);
      assert.equal(store.conversations.length, 0);
      assert.equal(store.messages[0].conversationId, undefined);

      const firstRun = await migrateDirectMessages({ dryRun: false, logger: silentLogger });
      assert.equal(firstRun.conversationsCreated, 1);
      assert.equal(firstRun.membersUpserted, 2);
      assert.equal(firstRun.messagesUpdated, 2);
      assert.ok(store.messages[0].conversationId);
      assert.equal(store.messages[0].messageType, "TEXT");
      assert.equal(store.messages[1].messageType, "IMAGE");

      // Re-running must be idempotent (0 changes)
      const secondRun = await migrateDirectMessages({ dryRun: false, logger: silentLogger });
      assert.equal(secondRun.legacyMessagesFound, 0);
      assert.equal(secondRun.conversationsCreated, 0);
      assert.equal(secondRun.messagesUpdated, 0);
    } finally {
      Message.collection.find = origMsgFind;
      Message.collection.bulkWrite = origMsgBulkWrite;
      Conversation.findOne = origConvFindOne;
      Conversation.create = origConvCreate;
      Conversation.updateOne = origConvUpdateOne;
      ConversationMember.updateOne = origMemberUpdateOne;
    }
  });
});
