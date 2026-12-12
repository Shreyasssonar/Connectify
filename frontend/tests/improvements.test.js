import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  createAudioFileFromChunks,
  formatAudioDuration,
  getExtensionForMimeType,
  mapMicrophoneError,
  selectSupportedAudioMimeType,
} from "../src/lib/audioRecorder.js";
import {
  MAX_DOCUMENT_SIZE,
  formatFileSize,
  getFileExtension,
  validateDocumentFile,
} from "../src/lib/documentUpload.js";
import { canDeleteMessageForEveryone } from "../src/lib/utils.js";
import { reconcileSentMessage } from "../src/store/useChatStore.js";
import { dedupeMeetingsById, upsertMeetingInList } from "../src/store/useMeetingStore.js";

test("Audio recorder: selects first supported MIME type without hardcoding", () => {
  const mockSafari = {
    isTypeSupported: (mime) => mime === "audio/mp4",
  };
  assert.equal(selectSupportedAudioMimeType(mockSafari), "audio/mp4");

  const mockChrome = {
    isTypeSupported: (mime) => mime === "audio/webm;codecs=opus" || mime === "audio/webm",
  };
  assert.equal(selectSupportedAudioMimeType(mockChrome), "audio/webm;codecs=opus");

  const mockNone = { isTypeSupported: () => false };
  assert.equal(selectSupportedAudioMimeType(mockNone), "");
});

test("Audio recorder: rejects empty chunks and builds File for non-empty chunks", () => {
  assert.equal(createAudioFileFromChunks([], "audio/webm"), null);
  assert.equal(createAudioFileFromChunks([new Blob([])], "audio/webm"), null);

  const nonEmpty = new Blob(["audio-bytes"], { type: "audio/ogg" });
  const file = createAudioFileFromChunks([nonEmpty], "audio/ogg;codecs=opus");
  assert.ok(file instanceof File);
  assert.match(file.name, /^voice-note-\d+\.ogg$/);
  assert.equal(getExtensionForMimeType("audio/mp4"), "m4a");
  assert.equal(formatAudioDuration(65), "01:05");
  assert.match(mapMicrophoneError({ name: "NotAllowedError" }), /permission denied/i);
  assert.match(mapMicrophoneError({ name: "NotFoundError" }), /No microphone/i);
});

test("Meeting store deduplication prevents duplicate meeting cards", () => {
  const m1 = { _id: "m-1", title: "Design Sync" };
  const m2 = { _id: "m-2", title: "Sprint Planning" };
  const duped = dedupeMeetingsById([m1, m2, { ...m1, title: "Design Sync Copy" }]);
  assert.equal(duped.length, 2);

  const afterSocketAndApi = upsertMeetingInList([m1, m2], { _id: "m-1", title: "Design Sync Updated" });
  assert.equal(afterSocketAndApi.length, 2);
  assert.equal(afterSocketAndApi[0].title, "Design Sync Updated");
});

test("Message deletion 5-minute window helper", () => {
  const now = 1_700_000_000_000;
  assert.equal(
    canDeleteMessageForEveryone(
      { role: "me", createdAt: new Date(now - 2 * 60 * 1000).toISOString() },
      now,
    ),
    true,
  );
  assert.equal(
    canDeleteMessageForEveryone(
      { role: "me", createdAt: new Date(now - 6 * 60 * 1000).toISOString() },
      now,
    ),
    false,
  );
  assert.equal(
    canDeleteMessageForEveryone(
      { role: "them", createdAt: new Date(now - 1000).toISOString() },
      now,
    ),
    false,
  );
});

test("Document upload validation enforces allowed formats and 3 MB limit", () => {
  assert.equal(getFileExtension("Quarterly_Report.PDF"), "pdf");
  assert.equal(formatFileSize(1536), "1.5 KB");

  const validPdf = validateDocumentFile({
    name: "spec.pdf",
    type: "application/pdf",
    size: 2 * 1024 * 1024,
  });
  assert.equal(validPdf.valid, true);

  const oversized = validateDocumentFile({
    name: "spec.pdf",
    type: "application/pdf",
    size: MAX_DOCUMENT_SIZE + 1,
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.error, /3 MB/i);

  const badExt = validateDocumentFile({
    name: "script.exe",
    type: "application/octet-stream",
    size: 500,
  });
  assert.equal(badExt.valid, false);

  const mismatch = validateDocumentFile({
    name: "report.pdf",
    type: "text/plain",
    size: 500,
  });
  assert.equal(mismatch.valid, false);
});

test("Contacts, Sidebar, Chat List, Confirmations, and Contextual Workspace defaults", () => {
  const srcRoot = path.resolve(import.meta.dirname, "../src");
  const chatPage = fs.readFileSync(path.join(srcRoot, "pages/ChatPage.jsx"), "utf8");
  const chatSidebar = fs.readFileSync(path.join(srcRoot, "components/chat/ChatSidebar.jsx"), "utf8");
  const appShell = fs.readFileSync(path.join(srcRoot, "components/layout/AppShell.jsx"), "utf8");
  const contactsPage = fs.readFileSync(path.join(srcRoot, "pages/ContactsPage.jsx"), "utf8");
  const chatHeader = fs.readFileSync(path.join(srcRoot, "components/chat/ChatHeader.jsx"), "utf8");
  const messageBubble = fs.readFileSync(path.join(srcRoot, "components/chat/MessageBubble.jsx"), "utf8");

  assert.match(chatPage, /useState\(false\)/);
  assert.doesNotMatch(chatPage, /getUsers\(\)/);
  assert.doesNotMatch(appShell, /QuickActionModal/);
  assert.doesNotMatch(appShell, /MenuIcon|Open navigation menu|toggleTheme|Toggle light or dark mode/);
  assert.match(appShell, /Global navigation rail/);
  assert.match(appShell, /Mobile quick navigation/);

  const authHeader = fs.readFileSync(path.join(srcRoot, "components/auth/AuthHeader.jsx"), "utf8");
  assert.doesNotMatch(authHeader, /ThemeToggle/);

  assert.match(chatSidebar, /No conversations yet/);
  assert.match(chatSidebar, /Discover people or start a conversation to get connected\./);
  assert.doesNotMatch(chatSidebar, /filter === "people"/);

  assert.doesNotMatch(contactsPage, /Alice Dev|Bob Dev|alice_dev|bob_dev/);
  assert.match(contactsPage, /No contacts yet/);
  assert.match(contactsPage, /Discover people on Connectify to start connecting\./);

  assert.match(chatHeader, /Delete this conversation\?/);
  assert.match(messageBubble, /Delete for me/);
  assert.match(messageBubble, /Delete this message for everyone\?/);
  assert.match(messageBubble, /ClockIcon/);
  assert.match(messageBubble, /retryMessage/);
  assert.match(messageBubble, /ImageLightbox/);

  const callsPage = fs.readFileSync(path.join(srcRoot, "pages/CallsPage.jsx"), "utf8");
  assert.match(callsPage, /deriveContactsFromConversations/);
  assert.doesNotMatch(callsPage, /getUsers\(/);

  const settingsPage = fs.readFileSync(path.join(srcRoot, "pages/SettingsPage.jsx"), "utf8");
  assert.match(settingsPage, /Back to Settings/);
  assert.match(settingsPage, /Theme updated to/);

  const authPage = fs.readFileSync(path.join(srcRoot, "pages/AuthPage.jsx"), "utf8");
  assert.match(authPage, /order-1/);
});

test("Optimistic message reconciliation prevents duplicates across REST and Socket.IO races", () => {
  const pending = {
    _id: "temp-123",
    clientTempId: "temp-123",
    text: "Hello world",
    status: "PENDING",
  };
  const canonical = {
    _id: "srv-999",
    clientTempId: "temp-123",
    text: "Hello world",
    status: "SENT",
  };

  // Case 1: REST ack arrives first, then Socket.IO event arrives
  const afterRest = reconcileSentMessage([pending], canonical, "temp-123");
  assert.equal(afterRest.length, 1);
  assert.equal(afterRest[0]._id, "srv-999");
  assert.equal(afterRest[0].status, "SENT");

  const afterSocket = reconcileSentMessage(afterRest, canonical, "temp-123");
  assert.equal(afterSocket.length, 1);
  assert.equal(afterSocket[0]._id, "srv-999");

  // Case 2: Socket.IO event arrives before REST ack
  const socketFirst = reconcileSentMessage([pending], canonical, "temp-123");
  assert.equal(socketFirst.length, 1);
  assert.equal(socketFirst[0]._id, "srv-999");
  const restSecond = reconcileSentMessage(socketFirst, canonical, "temp-123");
  assert.equal(restSecond.length, 1);
});
