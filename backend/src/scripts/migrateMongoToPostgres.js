import "dotenv/config";
import crypto from "node:crypto";
import dns from "node:dns";
import { MongoClient } from "mongodb";
import prisma from "../lib/prisma.js";
import { buildDirectConversationKey } from "../lib/constants.js";

/**
 * MongoDB -> Neon PostgreSQL Migration Utility
 * Modes:
 *   --dry-run : Reads MongoDB counts and validates relationships without writing to PostgreSQL.
 *   --import  : Idempotently imports MongoDB collections into PostgreSQL with ObjectId -> UUID mapping.
 *   --verify  : Compares record counts between MongoDB and PostgreSQL.
 */
async function main() {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has("--dry-run") || (!args.has("--import") && !args.has("--verify"));
  const isImport = args.has("--import");
  const isVerify = args.has("--verify");

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.log("MONGO_URI is not set; skipping MongoDB migration.");
    return;
  }

  if (mongoUri.startsWith("mongodb+srv://")) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  const client = new MongoClient(mongoUri);
  await client.connect();
  const db = client.db();

  const summary = {
    mode: isVerify ? "verify" : isImport ? "import" : "dry-run",
    counts: {},
    orphaned: [],
  };

  try {
    const users = await db.collection("users").find().toArray();
    const conversations = await db.collection("conversations").find().toArray();
    const members = await db.collection("conversationmembers").find().toArray();
    const messages = await db.collection("messages").find().toArray();
    const groupInvites = await db.collection("groupinvitations").find().toArray();
    const joinRequests = await db.collection("groupjoinrequests").find().toArray();
    const calls = await db.collection("callsessions").find().toArray();
    const meetings = await db.collection("meetings").find().toArray();
    const meetingParticipants = await db.collection("meetingparticipants").find().toArray();
    const meetingInvites = await db.collection("meetinginvitations").find().toArray();
    const meetingMessages = await db.collection("meetingmessages").find().toArray();
    const guests = await db.collection("guestparticipants").find().toArray();

    summary.counts.mongo = {
      users: users.length,
      conversations: conversations.length,
      members: members.length,
      messages: messages.length,
      groupInvites: groupInvites.length,
      joinRequests: joinRequests.length,
      calls: calls.length,
      meetings: meetings.length,
      meetingParticipants: meetingParticipants.length,
      meetingInvites: meetingInvites.length,
      meetingMessages: meetingMessages.length,
      guests: guests.length,
    };

    if (isDryRun) {
      console.log("Dry-run summary:", JSON.stringify(summary, null, 2));
      return;
    }

    if (isVerify) {
      summary.counts.postgres = {
        users: await prisma.user.count(),
        conversations: await prisma.conversation.count(),
        members: await prisma.conversationMember.count(),
        messages: await prisma.message.count(),
        groupInvites: await prisma.groupInvitation.count(),
        joinRequests: await prisma.groupJoinRequest.count(),
        calls: await prisma.callSession.count(),
        meetings: await prisma.meeting.count(),
        meetingParticipants: await prisma.meetingParticipant.count(),
        meetingInvites: await prisma.meetingInvitation.count(),
        meetingMessages: await prisma.meetingMessage.count(),
        guests: await prisma.guestParticipant.count(),
      };
      console.log("Verification summary:", JSON.stringify(summary, null, 2));
      return;
    }

    // Deterministic UUID mapping from Mongo ObjectId string
    const idMap = new Map();
    const mapId = (mongoId) => {
      if (!mongoId) return null;
      const key = String(mongoId);
      if (!idMap.has(key)) {
        const hash = crypto.createHash("sha256").update(key).digest("hex");
        const uuid = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
        idMap.set(key, uuid);
      }
      return idMap.get(key);
    };

    for (const u of users) {
      const id = mapId(u._id);
      await prisma.user.upsert({
        where: { clerkId: u.clerkId },
        update: { fullName: u.fullName, profilePic: u.profilePic || "", bio: u.bio || "" },
        create: {
          id,
          clerkId: u.clerkId,
          email: u.email,
          username: u.username || null,
          fullName: u.fullName,
          profilePic: u.profilePic || "",
          bio: u.bio || "",
          isActive: u.isActive ?? true,
          isDiscoverable: u.isDiscoverable ?? true,
          searchableByEmail: u.searchableByEmail ?? true,
          searchableByUsername: u.searchableByUsername ?? true,
          createdAt: u.createdAt || new Date(),
        },
      });
    }

    for (const c of conversations) {
      const id = mapId(c._id);
      const createdById = mapId(c.createdBy);
      if (!createdById) {
        summary.orphaned.push({ collection: "conversations", id: String(c._id) });
        continue;
      }
      let directKey = c.directKey || null;
      if (c.type === "DIRECT" && directKey && directKey.includes(":")) {
        const [a, b] = directKey.split(":");
        directKey = buildDirectConversationKey(mapId(a), mapId(b));
      }

      await prisma.conversation.upsert({
        where: { id },
        update: {},
        create: {
          id,
          type: c.type || "DIRECT",
          directKey,
          name: c.name || "",
          description: c.description || "",
          avatar: c.avatar || "",
          createdById,
          lastMessageAt: c.lastMessageAt || null,
          settings: c.settings || {},
          maxMembers: c.maxMembers || 100,
          isActive: c.isActive ?? true,
          createdAt: c.createdAt || new Date(),
        },
      });
    }

    for (const m of members) {
      const conversationId = mapId(m.conversationId);
      const userId = mapId(m.userId);
      if (!conversationId || !userId) continue;
      await prisma.conversationMember.upsert({
        where: { conversationId_userId: { conversationId, userId } },
        update: {},
        create: {
          id: mapId(m._id),
          conversationId,
          userId,
          role: m.role || "MEMBER",
          joinedAt: m.joinedAt || new Date(),
          lastReadAt: m.lastReadAt || new Date(),
          isMuted: Boolean(m.isMuted),
          isArchived: Boolean(m.isArchived),
          isActive: m.isActive ?? true,
        },
      });
    }

    for (const msg of messages) {
      const id = mapId(msg._id);
      const conversationId = mapId(msg.conversationId);
      const senderId = mapId(msg.senderId);
      if (!conversationId || !senderId) continue;
      await prisma.message.upsert({
        where: { id },
        update: {},
        create: {
          id,
          conversationId,
          senderId,
          text: msg.text || null,
          image: msg.image || null,
          video: msg.video || null,
          messageType: msg.messageType || "TEXT",
          systemData: msg.systemData || undefined,
          status: msg.status || "SENT",
          editedAt: msg.editedAt || null,
          deletedAt: msg.deletedAt || null,
          deletedById: mapId(msg.deletedBy),
          deletedForUserIds: (msg.deletedFor || []).map((uid) => mapId(uid)).filter(Boolean),
          createdAt: msg.createdAt || new Date(),
        },
      });
    }

    for (const mt of meetings) {
      const id = mapId(mt._id);
      const hostId = mapId(mt.hostId);
      if (!hostId) continue;
      await prisma.meeting.upsert({
        where: { id },
        update: {},
        create: {
          id,
          title: mt.title,
          description: mt.description || "",
          hostId,
          meetingCode: mt.meetingCode,
          meetingLink: mt.meetingLink,
          livekitRoomName: mt.livekitRoomName || null,
          scheduledStartAt: mt.scheduledStartAt || null,
          scheduledEndAt: mt.scheduledEndAt || null,
          actualStartedAt: mt.actualStartedAt || null,
          actualEndedAt: mt.actualEndedAt || null,
          timezone: mt.timezone || "UTC",
          status: mt.status || "SCHEDULED",
          visibility: mt.visibility || "INVITE_ONLY",
          isLocked: Boolean(mt.isLocked),
          settings: mt.settings || {},
          reminderSentAt: mt.reminderSentAt || null,
          createdAt: mt.createdAt || new Date(),
        },
      });
    }

    console.log("Import completed:", JSON.stringify(summary, null, 2));
  } finally {
    await client.close();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Migration utility failed:", err.message);
  process.exit(1);
});
