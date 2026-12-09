import "./setupEnv.js";
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User from "../src/models/user.model.js";
import Conversation from "../src/models/conversation.model.js";
import ConversationMember from "../src/models/conversationMember.model.js";
import {
  searchUsers,
  updateDiscoverySettings,
  blockUser,
  unblockUser,
} from "../src/controllers/user.controller.js";
import {
  createOrGetDirectConversation,
  findOrCreateDirectConversation,
} from "../src/controllers/conversation.controller.js";
import { presenceManager } from "../src/lib/socket.js";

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

function makeChain(result) {
  const chain = {
    _select: null,
    _sort: null,
    _skip: 0,
    _limit: null,
    select(fields) {
      this._select = fields;
      return chain;
    },
    sort(s) {
      this._sort = s;
      return chain;
    },
    skip(n) {
      this._skip = n;
      return chain;
    },
    limit(n) {
      this._limit = n;
      return chain;
    },
    lean: async () => result,
  };
  return chain;
}

test("Phase 10 — User Discovery Model & Schema", async (t) => {
  await t.test("User schema validates username format and discovery defaults", () => {
    const valid = new User({
      clerkId: "clerk_1",
      email: "John@Example.com",
      fullName: "John Smith",
      username: "John_01",
    });
    assert.equal(valid.validateSync(), undefined);
    assert.equal(valid.email, "john@example.com");
    assert.equal(valid.username, "john_01");
    assert.equal(valid.isActive, true);
    assert.equal(valid.isDiscoverable, true);
    assert.equal(valid.searchableByEmail, true);
    assert.equal(valid.searchableByUsername, true);

    const invalidUsername = new User({
      clerkId: "clerk_2",
      email: "jane@example.com",
      fullName: "Jane Doe",
      username: "bad username!",
    });
    assert.ok(invalidUsername.validateSync()?.errors?.username);
  });
});

test("Phase 10 — searchUsers controller", async (t) => {
  const origUserFind = User.find;
  const origIsUserOnline = presenceManager.isUserOnline;

  t.afterEach(() => {
    User.find = origUserFind;
    presenceManager.isUserOnline = origIsUserOnline;
  });

  await t.test("rejects empty, whitespace-only, or lone @ queries with 400", async () => {
    const myId = new mongoose.Types.ObjectId();
    for (const q of ["", "   ", "@"]) {
      const res = makeRes();
      await searchUsers({ user: { _id: myId, blockedUsers: [] }, query: { q } }, res);
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.success, false);
    }
  });

  await t.test("searches by exact lowercase email and respects privacy & exclusion filters", async () => {
    const myId = new mongoose.Types.ObjectId();
    const blockedId = new mongoose.Types.ObjectId();
    const aliceId = new mongoose.Types.ObjectId();
    let capturedFilter = null;
    let capturedSelect = null;

    User.find = (filter) => {
      capturedFilter = filter;
      const chain = makeChain([
        {
          _id: aliceId,
          username: "alice",
          fullName: "Alice Cooper",
          profilePic: "https://img/alice.png",
          bio: "Engineer",
          // Simulate DB only returning selected fields; email/clerkId must NOT appear in response
        },
      ]);
      const origSelect = chain.select.bind(chain);
      chain.select = (fields) => {
        capturedSelect = fields;
        return origSelect(fields);
      };
      return chain;
    };
    presenceManager.isUserOnline = (id) => String(id) === String(aliceId);

    const res = makeRes();
    await searchUsers(
      {
        user: { _id: myId, blockedUsers: [blockedId] },
        query: { q: "  ALICE@Example.COM  ", page: "1", limit: "20" },
      },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(capturedFilter.email, "alice@example.com");
    assert.deepEqual(capturedFilter.searchableByEmail, { $ne: false });
    assert.equal(capturedFilter.isActive.$ne, false);
    assert.equal(capturedFilter.isDiscoverable.$ne, false);
    assert.equal(capturedFilter._id.$ne, myId);
    assert.deepEqual(capturedFilter._id.$nin, [blockedId]);
    assert.equal(capturedFilter.blockedUsers.$ne, myId);
    assert.equal(capturedSelect, "_id username fullName profilePic bio");

    assert.equal(res.body.users.length, 1);
    assert.deepEqual(res.body.users[0], {
      _id: aliceId,
      username: "alice",
      displayName: "Alice Cooper",
      avatar: "https://img/alice.png",
      bio: "Engineer",
      isOnline: true,
    });
    assert.equal("email" in res.body.users[0], false);
    assert.equal("clerkId" in res.body.users[0], false);
    assert.deepEqual(res.body.pagination, { page: 1, limit: 20, hasMore: false });
  });

  await t.test("searches @username and partial name/username and paginates with hasMore", async () => {
    const myId = new mongoose.Types.ObjectId();
    const u1 = new mongoose.Types.ObjectId();
    const u2 = new mongoose.Types.ObjectId();
    const u3 = new mongoose.Types.ObjectId();
    let capturedFilter = null;

    User.find = (filter) => {
      capturedFilter = filter;
      // Return limit + 1 rows (3 rows when limit=2) to trigger hasMore=true
      return makeChain([
        { _id: u1, username: "john", fullName: "John One", profilePic: "", bio: "" },
        { _id: u2, username: "johnny", fullName: "John Two", profilePic: "", bio: "" },
        { _id: u3, username: "john3", fullName: "John Three", profilePic: "", bio: "" },
      ]);
    };
    presenceManager.isUserOnline = () => false;

    const res = makeRes();
    await searchUsers(
      { user: { _id: myId, blockedUsers: [] }, query: { q: "@John", page: "1", limit: "2" } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(capturedFilter.$or));
    // @John triggers username prefix + fullName regex (with searchableByUsername: true)
    assert.equal(res.body.users.length, 2);
    assert.equal(res.body.pagination.hasMore, true);
    assert.equal(res.body.pagination.limit, 2);
  });

  await t.test("enforces per-user search rate limit (429)", async () => {
    const rateUserId = new mongoose.Types.ObjectId();
    User.find = () => makeChain([]);
    presenceManager.isUserOnline = () => false;

    for (let i = 0; i < 30; i += 1) {
      const res = makeRes();
      await searchUsers({ user: { _id: rateUserId, blockedUsers: [] }, query: { q: "john" } }, res);
      assert.equal(res.statusCode, 200);
    }

    const limitedRes = makeRes();
    await searchUsers(
      { user: { _id: rateUserId, blockedUsers: [] }, query: { q: "john" } },
      limitedRes
    );
    assert.equal(limitedRes.statusCode, 429);
  });
});

test("Phase 10 — updateDiscoverySettings & block/unblock", async (t) => {
  const origUpdateOne = User.updateOne;
  const origFindByIdAndUpdate = User.findByIdAndUpdate;

  t.afterEach(() => {
    User.updateOne = origUpdateOne;
    User.findByIdAndUpdate = origFindByIdAndUpdate;
  });

  await t.test("rejects invalid username format with 400", async () => {
    const res = makeRes();
    await updateDiscoverySettings(
      { user: { _id: new mongoose.Types.ObjectId() }, body: { username: "a b!" } },
      res
    );
    assert.equal(res.statusCode, 400);
  });

  await t.test("rejects duplicate username with 409", async () => {
    const myId = new mongoose.Types.ObjectId();
    User.findByIdAndUpdate = () => ({
      select: async () => {
        const err = new Error("duplicate username");
        err.code = 11000;
        throw err;
      },
    });
    const res = makeRes();
    await updateDiscoverySettings({ user: { _id: myId }, body: { username: "taken_name" } }, res);
    assert.equal(res.statusCode, 409);
  });

  await t.test("blockUser prevents blocking self with 400", async () => {
    const myId = new mongoose.Types.ObjectId();
    const res = makeRes();
    await blockUser({ user: { _id: myId }, params: { userId: String(myId) } }, res);
    assert.equal(res.statusCode, 400);
  });

  await t.test("unblockUser updates blockedUsers and returns 200", async () => {
    const myId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();
    User.updateOne = async () => ({ acknowledged: true, modifiedCount: 1 });
    const res = makeRes();
    await unblockUser({ user: { _id: myId }, params: { userId: String(targetId) } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.unblockedUserId, String(targetId));
  });
});

test("Phase 10 — Direct conversation privacy, blocking & duplicate prevention", async (t) => {
  const origUserFindById = User.findById;
  const origConvFindOne = Conversation.findOne;
  const origConvCreate = Conversation.create;
  const origMemberUpdateOne = ConversationMember.updateOne;
  const origMemberFind = ConversationMember.find;

  t.afterEach(() => {
    User.findById = origUserFindById;
    Conversation.findOne = origConvFindOne;
    Conversation.create = origConvCreate;
    ConversationMember.updateOne = origMemberUpdateOne;
    ConversationMember.find = origMemberFind;
  });

  await t.test("createOrGetDirectConversation rejects inactive target user with 404", async () => {
    const myId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();

    User.findById = () => ({
      select: async () => ({ _id: targetId, isActive: false, blockedUsers: [] }),
    });

    const res = makeRes();
    await createOrGetDirectConversation(
      { user: { _id: myId, blockedUsers: [] }, params: { userId: String(targetId) } },
      res
    );
    assert.equal(res.statusCode, 404);
  });

  await t.test("createOrGetDirectConversation rejects bidirectionally blocked users with 403", async () => {
    const myId = new mongoose.Types.ObjectId();
    const targetId = new mongoose.Types.ObjectId();

    // Case 1: target blocked current user
    User.findById = () => ({
      select: async () => ({ _id: targetId, isActive: true, blockedUsers: [myId] }),
    });
    const res1 = makeRes();
    await createOrGetDirectConversation(
      { user: { _id: myId, blockedUsers: [] }, params: { userId: String(targetId) } },
      res1
    );
    assert.equal(res1.statusCode, 403);

    // Case 2: current user blocked target
    User.findById = () => ({
      select: async () => ({ _id: targetId, isActive: true, blockedUsers: [] }),
    });
    const res2 = makeRes();
    await createOrGetDirectConversation(
      { user: { _id: myId, blockedUsers: [targetId] }, params: { userId: String(targetId) } },
      res2
    );
    assert.equal(res2.statusCode, 403);
  });

  await t.test("findOrCreateDirectConversation handles concurrent E11000 duplicate key safely", async () => {
    const userA = new mongoose.Types.ObjectId();
    const userB = new mongoose.Types.ObjectId();
    const existingConv = { _id: new mongoose.Types.ObjectId(), type: "DIRECT" };

    let findCalls = 0;
    Conversation.findOne = () => ({
      populate: async () => {
        findCalls += 1;
        return findCalls === 1 ? null : existingConv;
      },
    });
    Conversation.create = async () => {
      const err = new Error("duplicate key");
      err.code = 11000;
      throw err;
    };
    ConversationMember.updateOne = async () => ({ acknowledged: true });
    ConversationMember.find = () => ({
      populate: () => ({
        lean: async () => [],
      }),
    });

    const result = await findOrCreateDirectConversation(userA, userB);
    assert.equal(result.conversation._id, existingConv._id);
    assert.equal(result.created, false);
  });
});
