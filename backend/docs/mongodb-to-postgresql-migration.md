# Connectify — MongoDB + Mongoose to Neon PostgreSQL + Prisma ORM Migration Plan

## 1. Existing MongoDB Models (Inventory)

Inspected `backend/src/models/*.model.js`:

1. **`User`** (`user.model.js`)
   - `clerkId` (unique), `email` (unique, lowercase), `username` (unique, sparse, lowercase, regex `^[a-z0-9_]{3,30}$`), `fullName`, `profilePic`, `bio`, `isActive`, `isDiscoverable`, `searchableByEmail`, `searchableByUsername`, `blockedUsers` (`[ObjectId -> User]`), timestamps.
2. **`Conversation`** (`conversation.model.js`)
   - `type` (`DIRECT | GROUP`), `directKey` (unique sparse canonical `<id1>:<id2>`), `name`, `description`, `avatar`, `createdBy` (`ObjectId -> User`), `admins` (`[ObjectId -> User]`), `lastMessage` (`ObjectId -> Message`), `lastMessageAt`, `pinnedMessages` (`[{ messageId, pinnedBy, pinnedAt }]`), `settings` (nested object with `allowMemberMessages`, `allowMemberInvites`, `whoCanEditInfo`, `whoCanAddMembers`, `whoCanRemoveMembers`, `whoCanPinMessages`, `visibility`, `requireApproval`), `maxMembers`, `isActive`, timestamps.
3. **`ConversationMember`** (`conversationMember.model.js`)
   - `conversationId` (`ObjectId -> Conversation`), `userId` (`ObjectId -> User`), `role` (`OWNER | ADMIN | MEMBER`), `joinedAt`, `lastReadAt`, `isMuted`, `isArchived`, `isActive`, timestamps.
4. **`Message`** (`message.model.js`)
   - `conversationId` (`ObjectId -> Conversation`), `senderId` (`ObjectId -> User`), `receiverId` (legacy optional), `text`, `image`, `video`, `messageType` (`TEXT | IMAGE | VIDEO | FILE | SYSTEM`), `systemData` (`Mixed`), `status` (`SENT | DELIVERED | READ`), `deliveredTo` (`[{ userId, deliveredAt }]`), `readBy` (`[{ userId, readAt }]`), `reactions` (`[{ userId, emoji, reactedAt }]`), `replyTo` (`ObjectId -> Message`), `forwardedFrom` (`{ messageId, conversationId, senderId, senderName }`), `editedAt`, `deletedAt`, `deletedBy`, `deletedFor` (`[ObjectId -> User]`), timestamps.
5. **`GroupInvitation`** (`groupInvitation.model.js`)
   - `conversationId`, `tokenHash` (unique), `createdBy`, `expiresAt`, `maxUses`, `useCount`, `isRevoked`, `revokedAt`, `revokedBy`, timestamps.
6. **`GroupJoinRequest`** (`groupJoinRequest.model.js`)
   - `conversationId`, `userId`, `invitationId`, `status` (`PENDING | APPROVED | REJECTED | EXPIRED`), `message`, `reviewedBy`, `reviewedAt`, `expiresAt`, timestamps.
7. **`CallSession`** (`callSession.model.js`)
   - `callId` (unique string), `conversationId`, `callerId`, `recipientId`, `callType` (`AUDIO | VIDEO`), `status` (`INITIATING | RINGING | ACCEPTED | REJECTED | CANCELLED | BUSY | MISSED | ENDED | FAILED`), `startedAt`, `acceptedAt`, `endedAt`, `duration`, `endedBy`, `failureReason`, timestamps.
8. **`Meeting`** (`meeting.model.js`)
   - `title`, `description`, `hostId`, `meetingCode` (unique), `meetingLink`, `livekitRoomName` (unique sparse), `scheduledStartAt`, `scheduledEndAt`, `actualStartedAt`, `actualEndedAt`, `timezone`, `status` (`SCHEDULED | LIVE | ENDED | CANCELLED | EXPIRED`), `visibility` (`PRIVATE | INVITE_ONLY | PUBLIC_AUTH`), `isLocked`, `activeScreenShare` (`{ identity, displayName, startedAt }`), `settings` (19 fields), `reminderSentAt`, `auditLog` (`[{ action, actorId, at, details }]`), timestamps.
9. **`MeetingParticipant`** (`meetingParticipant.model.js`)
   - `meetingId`, `userId`, `role` (`HOST | CO_HOST | PARTICIPANT`), `status` (`INVITED | ACCEPTED | DECLINED | JOINED | LEFT | REMOVED`), `invitedBy`, `joinedAt`, `leftAt`, `attendanceDurationSeconds`, timestamps.
10. **`MeetingInvitation`** (`meetingInvitation.model.js`)
    - `meetingId`, `invitedBy`, `email`, `tokenHash` (unique sparse), `expiresAt`, `status` (`PENDING | ACCEPTED | DECLINED | REVOKED | EXPIRED`), `emailDeliveryStatus`, `type` (`EMAIL | GUEST_LINK`), `maxUses`, `useCount`, `revokedAt`, `revokedBy`, timestamps.
11. **`MeetingMessage`** (`meetingMessage.model.js`)
    - `meetingId`, `senderType` (`USER | GUEST`), `senderId` (string), `senderDisplayName`, `message`, `editedAt`, `deletedAt`, timestamps.
12. **`GuestParticipant`** (`guestParticipant.model.js`)
    - `meetingId`, `guestId` (unique string), `displayName`, `email`, `emailVerified`, `invitationId`, `status` (`PENDING | WAITING | ADMITTED | JOINED | LEFT | DENIED | REMOVED | BLOCKED | EXPIRED`), `role` (`GUEST`), `permissions` (`{ canChat, canUseMicrophone, canUseCamera, canShareScreen }`), `joinedAt`, `lastSeenAt`, `leftAt`, `removedAt`, `blockedAt`, `tokenVersion`, timestamps.

---

## 2. Existing Database Relationships

- `User` 1:N `UserBlock` (self-referencing M:N `blockedUsers`)
- `User` 1:N `ConversationMember` N:1 `Conversation`
- `Conversation` 1:N `Message` (plus self-referencing `replyTo` and `forwardedFrom`, and `Conversation.lastMessage`)
- `Message` 1:N `MessageReceipt` (replaces embedded `deliveredTo` / `readBy`), `MessageReaction` (replaces embedded `reactions`), `PinnedMessage` (replaces `Conversation.pinnedMessages`)
- `Conversation` 1:N `GroupInvitation`, `GroupJoinRequest`
- `Conversation` 1:N `CallSession` (with `callerId` and `recipientId` -> `User`)
- `User` 1:N `Meeting` (as host)
- `Meeting` 1:N `MeetingParticipant`, `MeetingInvitation`, `MeetingMessage`, `GuestParticipant`
- `MeetingInvitation` 1:N `GuestParticipant`

---

## 3. Existing Indexes and Constraints

- `User`: unique(`clerkId`), unique(`email`), unique(`username`), index(`isDiscoverable, isActive`), text(`fullName, username`).
- `Conversation`: unique(`directKey`), index(`isActive, lastMessageAt, updatedAt`).
- `ConversationMember`: unique(`conversationId, userId`), index(`userId, isActive`), partial unique(`conversationId` where `role = 'OWNER' AND isActive = true`).
- `Message`: index(`conversationId, createdAt`), text(`conversationId, text`).
- `GroupInvitation`: unique(`tokenHash`), index(`expiresAt`), index(`conversationId, isRevoked, expiresAt`).
- `GroupJoinRequest`: partial unique(`conversationId, userId` where `status = 'PENDING'`), index(`conversationId, status, createdAt`).
- `CallSession`: unique(`callId`), index(`callerId, createdAt`), index(`recipientId, createdAt`), index(`conversationId, createdAt`), index(`status`).
- `Meeting`: unique(`meetingCode`), unique(`livekitRoomName`), index(`hostId, status, scheduledStartAt`), index(`status, scheduledStartAt, reminderSentAt`).
- `MeetingParticipant`: unique(`meetingId, userId`), index(`userId, status`).
- `MeetingInvitation`: unique(`tokenHash`), index(`meetingId, email`).
- `MeetingMessage`: index(`meetingId, createdAt`).
- `GuestParticipant`: unique(`guestId`), index(`meetingId, status`), index(`meetingId, email`).

---

## 4. Existing Aggregation Queries

- `Message.aggregate(...)` or `countDocuments` in unread count calculation (`conversation.controller.js`) — counts unread messages per conversation where `createdAt > member.lastReadAt` and `senderId != userId` and `deletedAt == null`. In PostgreSQL/Prisma this is cleanly expressed with a `GROUP BY conversation_id` query or `prisma.message.count(...)` / `$queryRaw`.

---

## 5. Existing Transaction Workflows & Atomic Operations

1. **Ownership Transfer** (`group.controller.js:755` `mongoose.startSession()`): Atomically demotes current `OWNER` to `ADMIN` and promotes target `ADMIN`/`MEMBER` to `OWNER`, then inserts a `SYSTEM` message.
2. **Direct Conversation Creation** (`conversation.controller.js`): Handles concurrent `E11000` duplicate key on `directKey` by catching unique constraint error and fetching the existing conversation.
3. **Group Invitation Usage** (`groupInvitation.controller.js`): Atomically increments `useCount` while checking `useCount < maxUses`.
4. **Screen Share Lock** (`livekit.controller.js`): Atomically acquires `activeScreenShare` when `activeScreenShare.identity` is null or matches actor.
5. **Group Creation, Meeting Creation, Guest Admission**: Multi-table writes wrapped in `prisma.$transaction(...)`.

---

## 6. Existing Database-Dependent Business Rules

- **Direct conversations**: Canonical `directKey` (`[idA, idB].sort().join(":")`), bidirectional block check (`blockedUsers`), inactive user check.
- **Groups**: Single active `OWNER` per group, cannot leave as `OWNER` without transferring ownership first, role-based settings (`whoCanEditInfo`, `whoCanAddMembers`, `whoCanRemoveMembers`, `whoCanPinMessages`, `allowMemberMessages`, `allowMemberInvites`), max 10 pinned messages, invitation token SHA-256 hashing, expiry, maxUses, revocation, approval queue.
- **Messages**: Edit/delete time limits & ownership, `deletedFor` per-user soft delete, `deletedAt` global soft delete, `replyTo` must belong to same conversation, toggle reaction per user+emoji.
- **Calls**: Multi-device socket rooms, ringing timeout -> `MISSED`, busy detection, duration calculation on `END`.
- **Meetings & LiveKit**: IANA timezone validation, early join window, `HOST` / `CO_HOST` / `PARTICIPANT` permissions, idempotent `livekitRoomName`, webhook deduplication, reminder idempotency (`reminderSentAt`).
- **Guests**: Separate `GuestParticipant` & `GuestSession` without Clerk auth, `tokenVersion` invalidation, `WAITING` -> `ADMITTED` -> `JOINED` -> `REMOVED`/`BLOCKED` preventing reconnection.

---

## 7. PostgreSQL Schema Proposal (Prisma)

- **UUID primary keys** (`@id @default(uuid())`) across all relational tables.
- **Normalized tables** for `User`, `UserProfile`, `UserSettings`, `UserDevice`, `UserBlock`, `ConnectionRequest`, `Conversation`, `ConversationMember`, `Message`, `MessageReceipt`, `MessageReaction`, `MessageAttachment`, `PinnedMessage`, `SavedMessage`, `GroupInvitation`, `GroupJoinRequest`, `CallSession`, `CallParticipant`, `Meeting`, `MeetingParticipant`, `MeetingInvitation`, `MeetingMessage`, `MeetingAuditLog`, `GuestParticipant`, `GuestSession`, `Notification`.
- **PostgreSQL partial unique indexes** (via raw SQL in migration) for:
  - One active `OWNER` per `ConversationMember` (`WHERE role = 'OWNER' AND is_active = true`)
  - One `PENDING` `GroupJoinRequest` per `(conversation_id, user_id)` (`WHERE status = 'PENDING'`)

---

## 8. Migration Risks

1. **ID Format Transition**: MongoDB `ObjectId` (24-char hex) vs PostgreSQL `UUID` (36-char). All `isValidObjectId` checks in controllers must be replaced with a general `isValidId` supporting UUIDs (and preserving `clerkId` / `guestId` / `callId` string formats).
2. **Response Shape Compatibility**: Existing frontend expects `_id` on returned objects (e.g., `user._id`, `conversation._id`, `message._id`, `meeting._id`). The Prisma service/serializer layer will map `id` -> `_id` (alongside `id`) so **zero frontend API contracts break**.
3. **Unique Constraint Errors**: Mongoose `error.code === 11000` must be updated to Prisma `error.code === "P2002"`.
4. **Partial Unique Indexes**: Prisma schema syntax does not natively express `WHERE` clauses on `@@unique`, so we add those two partial unique indexes directly in the generated SQL migration file.

---

## 9. Files Requiring Modification

- `backend/package.json`, `backend/.env`, `backend/.env.example`
- `backend/prisma/schema.prisma`, `backend/prisma/migrations/*`, `backend/prisma/seed.js`
- `backend/src/lib/prisma.js`, `backend/src/lib/db.js`, `backend/src/index.js`
- `backend/src/services/*.service.js`
- `backend/src/controllers/*.controller.js`
- `backend/src/middleware/auth.middleware.js`
- `backend/src/lib/callSignaling.js`, `guestAuth.js`, `guestSignaling.js`, `meetingReminders.js`, `meetingSignaling.js`, `socketAuth.js`
- `backend/src/webhooks/clerk.webhook.js`
- `backend/src/scripts/migrateMongoToPostgres.js`
- `backend/tests/*.test.js`
