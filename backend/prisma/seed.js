import "dotenv/config";
import prisma from "../src/lib/prisma.js";
import { buildDirectConversationKey } from "../src/lib/constants.js";

async function seed() {
  if (process.env.NODE_ENV === "production") {
    console.error("Refusing to run development seed script in production.");
    process.exit(1);
  }

  const alice = await prisma.user.upsert({
    where: { email: "alice.dev@connectify.local" },
    update: {},
    create: {
      clerkId: "seed_clerk_alice",
      email: "alice.dev@connectify.local",
      username: "alice_dev",
      fullName: "Alice Dev",
      bio: "Connectify development user",
      profile: { create: { displayName: "Alice Dev" } },
      settings: { create: {} },
    },
  });

  const bob = await prisma.user.upsert({
    where: { email: "bob.dev@connectify.local" },
    update: {},
    create: {
      clerkId: "seed_clerk_bob",
      email: "bob.dev@connectify.local",
      username: "bob_dev",
      fullName: "Bob Dev",
      bio: "Connectify development user",
      profile: { create: { displayName: "Bob Dev" } },
      settings: { create: {} },
    },
  });

  const directKey = buildDirectConversationKey(alice.id, bob.id);
  let directConv = await prisma.conversation.findUnique({ where: { directKey } });
  if (!directConv) {
    directConv = await prisma.conversation.create({
      data: {
        type: "DIRECT",
        directKey,
        createdById: alice.id,
        members: {
          create: [
            { conversationId: undefined, userId: alice.id, role: "MEMBER" },
            { conversationId: undefined, userId: bob.id, role: "MEMBER" },
          ].map(({ userId, role }) => ({ userId, role })),
        },
      },
    });

    const msg = await prisma.message.create({
      data: {
        conversationId: directConv.id,
        senderId: alice.id,
        text: "Welcome to Connectify on Neon PostgreSQL!",
        messageType: "TEXT",
        status: "SENT",
      },
    });

    await prisma.conversation.update({
      where: { id: directConv.id },
      data: { lastMessageId: msg.id, lastMessageAt: msg.createdAt },
    });
  }

  const existingGroup = await prisma.conversation.findFirst({
    where: { type: "GROUP", name: "Connectify Dev Squad" },
  });
  if (!existingGroup) {
    await prisma.conversation.create({
      data: {
        type: "GROUP",
        name: "Connectify Dev Squad",
        description: "Development test group",
        createdById: alice.id,
        members: {
          create: [
            { userId: alice.id, role: "OWNER" },
            { userId: bob.id, role: "MEMBER" },
          ],
        },
      },
    });
  }

  const existingMeeting = await prisma.meeting.findUnique({
    where: { meetingCode: "dev-sync-001" },
  });
  if (!existingMeeting) {
    await prisma.meeting.create({
      data: {
        title: "Connectify Dev Sync",
        description: "Sample scheduled meeting for local testing",
        hostId: alice.id,
        meetingCode: "dev-sync-001",
        meetingLink: "http://localhost:5173/meetings/join/dev-sync-001",
        scheduledStartAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        scheduledEndAt: new Date(Date.now() + 25 * 60 * 60 * 1000),
        timezone: "UTC",
        status: "SCHEDULED",
        participants: {
          create: [
            { userId: alice.id, role: "HOST", status: "ACCEPTED" },
            { userId: bob.id, role: "PARTICIPANT", status: "INVITED", invitedById: alice.id },
          ],
        },
      },
    });
  }

  console.log("Development seed completed:", {
    users: [alice.email, bob.email],
    directConvId: directConv.id,
  });
}

seed()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
