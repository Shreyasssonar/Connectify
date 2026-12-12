import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import prisma from "../src/lib/prisma.js";
import { hasImageKitConfig, uploadChatMedia } from "../src/lib/imagekit.js";
import {
  MAX_AUDIO_FILE_SIZE,
  MAX_DOCUMENT_FILE_SIZE,
  MAX_FILE_SIZE,
  getMediaCategory,
  normalizeMimeType,
  sanitizeFileName,
  validateUploadFile,
} from "../src/middleware/upload.middleware.js";
import {
  findOrCreateDirectConversation,
  getUserConversations,
} from "../src/services/conversation.service.js";
import { createMessage, getPaginatedMessages } from "../src/services/message.service.js";
import { upsertUserFromClerk } from "../src/services/user.service.js";

test("Audio & Document upload validation: MIME normalization, allowlists, and size limits", () => {
  assert.equal(normalizeMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(getMediaCategory("audio/webm;codecs=opus"), "AUDIO");
  assert.equal(getMediaCategory("audio/ogg;codecs=opus"), "AUDIO");
  assert.equal(getMediaCategory("audio/mp4"), "AUDIO");
  assert.equal(getMediaCategory("image/png"), "IMAGE");
  assert.equal(getMediaCategory("video/mp4"), "VIDEO");
  assert.equal(getMediaCategory("application/x-msdownload"), null);
  assert.equal(getMediaCategory("image/svg+xml"), null);

  // Valid audio
  const validAudio = validateUploadFile({
    mimetype: "audio/webm;codecs=opus",
    originalname: "voice.webm",
    size: 512 * 1024,
  });
  assert.equal(validAudio.valid, true);
  assert.equal(validAudio.category, "AUDIO");

  // Oversized audio (> 10 MB)
  const oversizedAudio = validateUploadFile({
    mimetype: "audio/webm",
    originalname: "voice.webm",
    size: MAX_AUDIO_FILE_SIZE + 1,
  });
  assert.equal(oversizedAudio.valid, false);
  assert.match(oversizedAudio.error, /10 MB/i);

  // Valid documents under 3 MB
  const validDocs = [
    ["application/pdf", "spec.pdf"],
    ["application/msword", "legacy.doc"],
    ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "report.docx"],
    ["application/vnd.ms-excel", "sheet.xls"],
    ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "data.xlsx"],
    ["application/vnd.ms-powerpoint", "deck.ppt"],
    ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "slides.pptx"],
    ["text/plain", "notes.txt"],
    ["text/csv", "export.csv"],
  ];
  for (const [mimetype, originalname] of validDocs) {
    const res = validateUploadFile({ mimetype, originalname, size: 1024 * 1024 });
    assert.equal(res.valid, true, `Expected ${originalname} (${mimetype}) to be valid`);
    assert.equal(res.category, "FILE");
  }

  // Document over 3 MB rejected
  const oversizedDoc = validateUploadFile({
    mimetype: "application/pdf",
    originalname: "huge.pdf",
    size: MAX_DOCUMENT_FILE_SIZE + 1,
  });
  assert.equal(oversizedDoc.valid, false);
  assert.match(oversizedDoc.error, /3 MB/i);

  // MIME / extension mismatch rejected
  const mismatch = validateUploadFile({
    mimetype: "text/plain",
    originalname: "fake.pdf",
    size: 1024,
  });
  assert.equal(mismatch.valid, false);

  // Path traversal sanitized
  assert.equal(sanitizeFileName("../../etc/passwd.txt"), "passwd.txt");

  // Video over 25 MB rejected
  const oversizedVideo = validateUploadFile({
    mimetype: "video/mp4",
    originalname: "clip.mp4",
    size: MAX_FILE_SIZE + 1,
  });
  assert.equal(oversizedVideo.valid, false);
});

test("PostgreSQL integration: Delete for me, 5-min Delete for everyone, and user-specific chat hiding", async () => {
  const ts = Date.now();
  const sender = await upsertUserFromClerk({
    clerkId: `test_del_sender_${ts}`,
    email: `del_sender_${ts}@test.local`,
    fullName: "Sender Test",
    username: `sender_${ts}`,
  });
  const receiver = await upsertUserFromClerk({
    clerkId: `test_del_receiver_${ts}`,
    email: `del_receiver_${ts}@test.local`,
    fullName: "Receiver Test",
    username: `receiver_${ts}`,
  });

  let convId = null;
  try {
    const { conversation } = await findOrCreateDirectConversation(sender.id, receiver.id);
    convId = conversation.id;

    const msg1 = await createMessage({
      conversationId: conversation.id,
      senderId: sender.id,
      text: "Delete for me test",
      messageType: "TEXT",
    });

    // 1. Delete for me: sender hides msg1 via MessageDeletion
    await prisma.messageDeletion.upsert({
      where: { messageId_userId: { messageId: msg1.id, userId: sender.id } },
      update: {},
      create: { messageId: msg1.id, userId: sender.id },
    });

    const senderHistory = await getPaginatedMessages(conversation.id, sender.id, { page: 1, limit: 20 });
    const receiverHistory = await getPaginatedMessages(conversation.id, receiver.id, { page: 1, limit: 20 });

    assert.equal(senderHistory.messages.some((m) => m.id === msg1.id), false);
    assert.equal(receiverHistory.messages.some((m) => m.id === msg1.id), true);

    // 2. Delete for everyone within 5 minutes (atomic updateMany)
    const msg2 = await createMessage({
      conversationId: conversation.id,
      senderId: sender.id,
      text: "Delete for everyone test",
      messageType: "TEXT",
    });

    const cutoff = new Date(Date.now() - 5 * 60 * 1000);
    const withinWindow = await prisma.message.updateMany({
      where: {
        id: msg2.id,
        conversationId: conversation.id,
        senderId: sender.id,
        deletedAt: null,
        createdAt: { gte: cutoff },
      },
      data: { deletedAt: new Date(), deletedById: sender.id, text: "" },
    });
    assert.equal(withinWindow.count, 1);

    // 3. Cannot delete for everyone after 5 minutes
    const oldMsg = await createMessage({
      conversationId: conversation.id,
      senderId: sender.id,
      text: "Old message",
      messageType: "TEXT",
    });
    await prisma.message.update({
      where: { id: oldMsg.id },
      data: { createdAt: new Date(Date.now() - 6 * 60 * 1000) },
    });

    const expiredAttempt = await prisma.message.updateMany({
      where: {
        id: oldMsg.id,
        conversationId: conversation.id,
        senderId: sender.id,
        deletedAt: null,
        createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
      },
      data: { deletedAt: new Date(), deletedById: sender.id, text: "" },
    });
    assert.equal(expiredAttempt.count, 0);

    // 4. User-specific chat hiding (isArchived)
    await prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: conversation.id, userId: sender.id } },
      data: { isArchived: true },
    });
    const senderConvs = await getUserConversations(sender.id);
    const receiverConvs = await getUserConversations(receiver.id);
    assert.equal(senderConvs.some((c) => c.id === conversation.id), false);
    assert.equal(receiverConvs.some((c) => c.id === conversation.id), true);
  } finally {
    if (convId) {
      await prisma.conversation.deleteMany({ where: { id: convId } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [sender.id, receiver.id] } },
    });
  }
});

test("ImageKit real document upload and download verification", async (t) => {
  if (!hasImageKitConfig()) {
    t.skip("IMAGEKIT_PRIVATE_KEY not configured");
    return;
  }

  const sampleText = `Connectify document upload test ${Date.now()}`;
  const url = await uploadChatMedia({
    originalname: "test-doc.txt",
    mimetype: "text/plain",
    buffer: Buffer.from(sampleText, "utf8"),
  });

  assert.ok(url && url.startsWith("http"), "Expected ImageKit URL");
  const resp = await fetch(url);
  assert.equal(resp.ok, true, `Expected HTTP 200 downloading ${url}`);
  const downloaded = await resp.text();
  assert.equal(downloaded, sampleText);
});
