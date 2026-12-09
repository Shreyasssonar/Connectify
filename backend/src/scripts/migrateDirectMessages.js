import "dotenv/config";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import Conversation, { buildDirectConversationKey } from "../models/conversation.model.js";
import ConversationMember from "../models/conversationMember.model.js";
import Message from "../models/message.model.js";

function inferMessageType(msg) {
  if (msg.messageType) return msg.messageType;
  if (msg.video) return "VIDEO";
  if (msg.image) return "IMAGE";
  return "TEXT";
}

/**
 * Idempotently migrates legacy 1-to-1 messages (senderId + receiverId)
 * into DIRECT Conversation + ConversationMember + conversationId-linked Messages.
 */
export async function migrateDirectMessages({ dryRun = false, logger = console } = {}) {
  const legacyMessages = await Message.collection
    .find({
      $or: [{ conversationId: { $exists: false } }, { conversationId: null }],
      senderId: { $exists: true, $ne: null },
      receiverId: { $exists: true, $ne: null },
    })
    .sort({ createdAt: 1 })
    .toArray();

  if (legacyMessages.length === 0) {
    logger.log("No legacy messages require migration.");
    return {
      legacyMessagesFound: 0,
      conversationsCreated: 0,
      membersUpserted: 0,
      messagesUpdated: 0,
      dryRun,
    };
  }

  const groupedByPair = new Map();
  for (const msg of legacyMessages) {
    const key = buildDirectConversationKey(msg.senderId, msg.receiverId);
    if (!groupedByPair.has(key)) {
      groupedByPair.set(key, {
        userA: msg.senderId,
        userB: msg.receiverId,
        messages: [],
      });
    }
    groupedByPair.get(key).messages.push(msg);
  }

  let conversationsCreated = 0;
  let membersUpserted = 0;
  let messagesUpdated = 0;

  for (const [directKey, group] of groupedByPair.entries()) {
    const latestMsg = group.messages[group.messages.length - 1];

    if (dryRun) {
      logger.log(
        `[DRY RUN] Would migrate ${group.messages.length} messages for pair ${directKey}`,
      );
      messagesUpdated += group.messages.length;
      continue;
    }

    let conversation = await Conversation.findOne({ directKey, type: "DIRECT" });
    if (!conversation) {
      conversation = await Conversation.create({
        type: "DIRECT",
        directKey,
        createdBy: group.userA,
        admins: [],
        lastMessage: latestMsg._id,
        lastMessageAt: latestMsg.createdAt || new Date(),
        isActive: true,
      });
      conversationsCreated += 1;
    }

    const memberOps = [group.userA, group.userB].map((userId) =>
      ConversationMember.updateOne(
        { conversationId: conversation._id, userId },
        {
          $setOnInsert: { role: "MEMBER", joinedAt: group.messages[0]?.createdAt || new Date() },
          $set: { isActive: true },
        },
        { upsert: true },
      ),
    );
    const memberResults = await Promise.all(memberOps);
    membersUpserted += memberResults.filter((r) => r.upsertedCount > 0).length;

    const bulkOps = group.messages.map((msg) => ({
      updateOne: {
        filter: { _id: msg._id },
        update: {
          $set: {
            conversationId: conversation._id,
            messageType: inferMessageType(msg),
          },
        },
      },
    }));

    const bulkResult = await Message.collection.bulkWrite(bulkOps);
    messagesUpdated += bulkResult.modifiedCount;

    if (
      !conversation.lastMessageAt ||
      (latestMsg.createdAt && new Date(latestMsg.createdAt) > new Date(conversation.lastMessageAt))
    ) {
      await Conversation.updateOne(
        { _id: conversation._id },
        { $set: { lastMessage: latestMsg._id, lastMessageAt: latestMsg.createdAt || new Date() } },
      );
    }
  }

  const summary = {
    legacyMessagesFound: legacyMessages.length,
    conversationsCreated,
    membersUpserted,
    messagesUpdated,
    dryRun,
  };

  logger.log("Migration complete:", summary);
  return summary;
}

async function runCli() {
  const dryRun = process.argv.includes("--dry-run");
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error("MONGO_URI is required to run migration.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  try {
    await migrateDirectMessages({ dryRun });
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  });
}
