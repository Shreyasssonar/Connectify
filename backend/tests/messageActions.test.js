import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { io as ioc } from "../../frontend/node_modules/socket.io-client/build/esm/index.js";

import Conversation from "../src/models/conversation.model.js";
import ConversationMember from "../src/models/conversationMember.model.js";
import Message from "../src/models/message.model.js";
import User from "../src/models/user.model.js";
import {
  markMessagesReadForUser,
  sendConversationMessage,
} from "../src/controllers/conversation.controller.js";
import {
  deleteMessage,
  editMessage,
  forwardMessage,
  pinMessage,
  reactToMessage,
  searchMessages,
  unpinMessage,
} from "../src/controllers/messageActions.controller.js";
import { configureSocketServer, io } from "../src/lib/socket.js";
import { createSocketAuthMiddleware } from "../src/lib/socketAuth.js";
import { PresenceManager } from "../src/lib/presence.js";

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

test("Phase 3: Receipts, Replies, Reactions, Edit/Delete, Forward, Pins, Search", async (t) => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();
  const userC = new mongoose.Types.ObjectId();
  const convId = new mongoose.Types.ObjectId();
  const targetConvId = new mongoose.Types.ObjectId();
  const msgId = new mongoose.Types.ObjectId();

  await t.test("markMessagesReadForUser marks unread messages as READ and emits message:status", async () => {
    const origFind = Message.find;
    const origUpdateMany = Message.updateMany;
    const origMemberUpdateOne = ConversationMember.updateOne;
    const origMemberFind = ConversationMember.find;
    const origIoTo = io.to;

    const emitted = [];
    Message.find = () => ({
      select: () => ({
        lean: async () => [{ _id: msgId, status: "DELIVERED", readBy: [] }],
      }),
    });
    Message.updateMany = async () => ({ modifiedCount: 1 });
    ConversationMember.updateOne = async () => ({ modifiedCount: 1 });
    ConversationMember.find = () => ({
      select: () => ({
        lean: async () => [{ userId: userA }, { userId: userB }],
      }),
    });
    io.to = (rooms) => ({
      emit: (event, payload) => emitted.push({ rooms, event, payload }),
    });

    try {
      const updates = await markMessagesReadForUser(convId, userB);
      assert.equal(updates.length, 1);
      assert.equal(updates[0].status, "READ");
      assert.equal(updates[0].readByEntry.userId, String(userB));
      assert.equal(emitted[0].event, "message:status");
      assert.equal(emitted[0].payload.updates[0].status, "READ");
    } finally {
      Message.find = origFind;
      Message.updateMany = origUpdateMany;
      ConversationMember.updateOne = origMemberUpdateOne;
      ConversationMember.find = origMemberFind;
      io.to = origIoTo;
    }
  });

  await t.test("sendConversationMessage rejects replyTo from a different conversation", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMsgFindOne = Message.findOne;

    Conversation.findOne = async () => ({ _id: convId, isActive: true });
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, isActive: true });
    Message.findOne = () => ({ select: () => ({ lean: async () => null }) });

    try {
      const res = makeRes();
      await sendConversationMessage(
        {
          user: { _id: userA },
          params: { conversationId: String(convId) },
          body: { text: "Reply", replyTo: String(new mongoose.Types.ObjectId()) },
          headers: {},
        },
        res,
      );
      assert.equal(res.statusCode, 400);
      assert.match(res.body.message, /reply/i);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      Message.findOne = origMsgFindOne;
    }
  });

  await t.test("reactToMessage creates, updates, and toggles off one reaction per user", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMsgFindOne = Message.findOne;
    const origIoTo = io.to;

    const msgDoc = {
      _id: msgId,
      conversationId: convId,
      deletedAt: null,
      reactions: [],
      async save() {
        return this;
      },
    };

    Conversation.findOne = async () => ({ _id: convId, isActive: true });
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, isActive: true });
    ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: userA }] }) });
    Message.findOne = async () => msgDoc;
    io.to = () => ({ emit: () => {} });

    try {
      // Add 👍
      const res1 = makeRes();
      await reactToMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) }, body: { emoji: "👍" } },
        res1,
      );
      assert.equal(res1.statusCode, 200);
      assert.equal(msgDoc.reactions.length, 1);
      assert.equal(msgDoc.reactions[0].emoji, "👍");

      // Change to ❤️ (must replace, not add second)
      const res2 = makeRes();
      await reactToMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) }, body: { emoji: "❤️" } },
        res2,
      );
      assert.equal(msgDoc.reactions.length, 1);
      assert.equal(msgDoc.reactions[0].emoji, "❤️");

      // Click ❤️ again -> removes reaction
      const res3 = makeRes();
      await reactToMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) }, body: { emoji: "❤️" } },
        res3,
      );
      assert.equal(msgDoc.reactions.length, 0);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      Message.findOne = origMsgFindOne;
      io.to = origIoTo;
    }
  });

  await t.test("editMessage and deleteMessage enforce ownership and time limits", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMsgFindOne = Message.findOne;
    const origIoTo = io.to;

    const msgDoc = {
      _id: msgId,
      conversationId: convId,
      senderId: userA,
      text: "Original",
      createdAt: new Date(Date.now() - 60 * 60 * 1000), // 1 hour old
      deletedAt: null,
      reactions: [],
      async save() {
        return this;
      },
    };

    Conversation.findOne = async () => ({ _id: convId, admins: [], isActive: true });
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userB, role: "MEMBER", isActive: true });
    ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: userA }, { userId: userB }] }) });
    Message.findOne = async () => msgDoc;
    io.to = () => ({ emit: () => {} });

    try {
      // User B cannot edit User A's message
      const resEditDenied = makeRes();
      await editMessage(
        { user: { _id: userB }, params: { conversationId: String(convId), messageId: String(msgId) }, body: { text: "Hacked" } },
        resEditDenied,
      );
      assert.equal(resEditDenied.statusCode, 403);

      // User B cannot delete User A's message for everyone
      const resDelDenied = makeRes();
      await deleteMessage(
        { user: { _id: userB }, params: { conversationId: String(convId), messageId: String(msgId) }, query: { scope: "everyone" } },
        resDelDenied,
      );
      assert.equal(resDelDenied.statusCode, 403);

      // User A cannot delete 1-hour-old message for everyone (exceeds 15m window)
      ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, role: "MEMBER", isActive: true });
      const resDelExpired = makeRes();
      await deleteMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) }, query: { scope: "everyone" } },
        resDelExpired,
      );
      assert.equal(resDelExpired.statusCode, 403);

      // User A can edit their own message
      const resEditOk = makeRes();
      await editMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) }, body: { text: "Edited!" } },
        resEditOk,
      );
      assert.equal(resEditOk.statusCode, 200);
      assert.equal(msgDoc.text, "Edited!");
      assert.ok(msgDoc.editedAt);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      Message.findOne = origMsgFindOne;
      io.to = origIoTo;
    }
  });

  await t.test("forwardMessage rejects unauthorized target conversation and succeeds for authorized ones", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMsgFindOne = Message.findOne;
    const origMsgCreate = Message.create;
    const origConvUpdateOne = Conversation.updateOne;
    const origUserFindById = User.findById;
    const origIoTo = io.to;

    Conversation.findOne = async () => ({ _id: convId, isActive: true });
    ConversationMember.findOne = async ({ conversationId }) =>
      String(conversationId) === String(convId) ? { conversationId, userId: userA, isActive: true } : null;
    Message.findOne = () => ({
      lean: async () => ({ _id: msgId, conversationId: convId, senderId: userB, text: "Secret", messageType: "TEXT" }),
    });

    try {
      const resDenied = makeRes();
      await forwardMessage(
        {
          user: { _id: userA },
          params: { conversationId: String(convId), messageId: String(msgId) },
          body: { targetConversationIds: [String(targetConvId)] },
        },
        resDenied,
      );
      assert.equal(resDenied.statusCode, 403);

      // Now authorize targetConvId
      ConversationMember.findOne = async () => ({ userId: userA, isActive: true });
      ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: userA }, { userId: userC }] }) });
      User.findById = () => ({ select: () => ({ lean: async () => ({ fullName: "Bob" }) }) });
      Message.create = async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc, createdAt: new Date() });
      Conversation.updateOne = async () => ({ modifiedCount: 1 });
      io.to = () => ({ emit: () => {} });

      const resOk = makeRes();
      await forwardMessage(
        {
          user: { _id: userA },
          params: { conversationId: String(convId), messageId: String(msgId) },
          body: { targetConversationIds: [String(targetConvId)] },
        },
        resOk,
      );
      assert.equal(resOk.statusCode, 201);
      assert.equal(resOk.body.forwardedMessages.length, 1);
      assert.equal(resOk.body.forwardedMessages[0].forwardedFrom.senderName, "Bob");
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      Message.findOne = origMsgFindOne;
      Message.create = origMsgCreate;
      Conversation.updateOne = origConvUpdateOne;
      User.findById = origUserFindById;
      io.to = origIoTo;
    }
  });

  await t.test("pinMessage & unpinMessage prevent duplicates and enforce permissions", async () => {
    const origConvFindOne = Conversation.findOne;
    const origMemberFindOne = ConversationMember.findOne;
    const origMemberFind = ConversationMember.find;
    const origMsgFindOne = Message.findOne;
    const origIoTo = io.to;

    const convDoc = {
      _id: convId,
      type: "DIRECT",
      pinnedMessages: [],
      async save() {
        return this;
      },
      async populate() {
        return this;
      },
    };

    Conversation.findOne = async () => convDoc;
    ConversationMember.findOne = async () => ({ conversationId: convId, userId: userA, role: "MEMBER", isActive: true });
    ConversationMember.find = () => ({ select: () => ({ lean: async () => [{ userId: userA }] }) });
    Message.findOne = () => ({ lean: async () => ({ _id: msgId, conversationId: convId }) });
    io.to = () => ({ emit: () => {} });

    try {
      const resPin = makeRes();
      await pinMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) } },
        resPin,
      );
      assert.equal(resPin.statusCode, 200);
      assert.equal(convDoc.pinnedMessages.length, 1);

      // Duplicate pin rejected
      const resDup = makeRes();
      await pinMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) } },
        resDup,
      );
      assert.equal(resDup.statusCode, 409);

      const resUnpin = makeRes();
      await unpinMessage(
        { user: { _id: userA }, params: { conversationId: String(convId), messageId: String(msgId) } },
        resUnpin,
      );
      assert.equal(resUnpin.statusCode, 200);
      assert.equal(convDoc.pinnedMessages.length, 0);
    } finally {
      Conversation.findOne = origConvFindOne;
      ConversationMember.findOne = origMemberFindOne;
      ConversationMember.find = origMemberFind;
      Message.findOne = origMsgFindOne;
      io.to = origIoTo;
    }
  });

  await t.test("searchMessages enforces membership and paginates results", async () => {
    const origMemberFind = ConversationMember.find;
    const origMsgCount = Message.countDocuments;
    const origMsgFind = Message.find;

    ConversationMember.find = () => ({
      select: () => ({ lean: async () => [{ conversationId: convId }] }),
    });
    Message.countDocuments = async () => 1;
    Message.find = () => ({
      populate: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({
              lean: async () => [{ _id: msgId, text: "hello world", conversationId: convId }],
            }),
          }),
        }),
      }),
    });

    try {
      const res = makeRes();
      await searchMessages(
        { user: { _id: userA }, query: { q: "hello", page: "1", limit: "10" } },
        res,
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.results.length, 1);
      assert.deepEqual(res.body.pagination, { page: 1, limit: 10, total: 1, hasMore: false });
    } finally {
      ConversationMember.find = origMemberFind;
      Message.countDocuments = origMsgCount;
      Message.find = origMsgFind;
    }
  });
});

test("Phase 3: Socket.IO typing indicators authorization and disconnect cleanup", async (t) => {
  const userA = String(new mongoose.Types.ObjectId());
  const userB = String(new mongoose.Types.ObjectId());
  const userC = String(new mongoose.Types.ObjectId());
  const convId = String(new mongoose.Types.ObjectId());

  const users = {
    clerk_a: { _id: userA, clerkId: "clerk_a" },
    clerk_b: { _id: userB, clerkId: "clerk_b" },
    clerk_c: { _id: userC, clerkId: "clerk_c" },
  };
  const tokens = { tok_a: { sub: "clerk_a" }, tok_b: { sub: "clerk_b" }, tok_c: { sub: "clerk_c" } };

  const httpServer = http.createServer();
  const socketServer = new Server(httpServer);
  const presence = new PresenceManager();

  configureSocketServer(socketServer, {
    presence,
    authMiddleware: createSocketAuthMiddleware({
      secretKey: "test",
      verifyTokenFn: async (tok) => tokens[tok],
      findUserByClerkId: async (cid) => users[cid],
    }),
    findConversationMembers: async (id) =>
      id === convId ? [{ userId: userA }, { userId: userB }] : [],
  });

  await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
  const { port } = httpServer.address();
  const url = `http://127.0.0.1:${port}`;

  t.after(() => new Promise((done) => socketServer.close(() => httpServer.close(done))));

  const connect = (token) =>
    new Promise((resolve) => {
      const c = ioc(url, { transports: ["websocket"], reconnection: false, auth: { token } });
      c.on("connect", () => resolve(c));
    });

  const clientA = await connect("tok_a");
  const clientB = await connect("tok_b");
  const clientC = await connect("tok_c");

  let senderReceivedTyping = false;
  let outsiderReceivedTyping = false;
  clientA.on("typing:start", () => {
    senderReceivedTyping = true;
  });
  clientC.on("typing:start", () => {
    outsiderReceivedTyping = true;
  });

  const bGotStart = new Promise((resolve) => clientB.once("typing:start", resolve));
  clientA.emit("typing:start", { conversationId: convId });
  const startPayload = await bGotStart;

  assert.equal(startPayload.conversationId, convId);
  assert.equal(startPayload.userId, userA);

  // Non-member C cannot emit typing:start to conversation
  clientC.emit("typing:start", { conversationId: convId });
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(senderReceivedTyping, false);
  assert.equal(outsiderReceivedTyping, false);

  // Disconnecting A automatically emits typing:stop to B
  const bGotStop = new Promise((resolve) => clientB.once("typing:stop", resolve));
  clientA.close();
  const stopPayload = await bGotStop;
  assert.equal(stopPayload.conversationId, convId);
  assert.equal(stopPayload.userId, userA);

  clientB.close();
  clientC.close();
  await new Promise((r) => setTimeout(r, 50));
});
