import mongoose from "mongoose";

export const GUEST_STATUSES = [
  "PENDING",
  "WAITING",
  "ADMITTED",
  "JOINED",
  "LEFT",
  "DENIED",
  "REMOVED",
  "BLOCKED",
  "EXPIRED",
];

const guestParticipantSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      required: true,
      index: true,
    },
    guestId: {
      type: String,
      required: true,
      unique: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    invitationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MeetingInvitation",
      default: null,
    },
    status: {
      type: String,
      enum: GUEST_STATUSES,
      default: "WAITING",
      index: true,
    },
    role: {
      type: String,
      enum: ["GUEST"],
      default: "GUEST",
    },
    permissions: {
      canChat: { type: Boolean, default: true },
      canUseMicrophone: { type: Boolean, default: true },
      canUseCamera: { type: Boolean, default: true },
      canShareScreen: { type: Boolean, default: false },
    },
    joinedAt: {
      type: Date,
      default: null,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
    },
    leftAt: {
      type: Date,
      default: null,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    blockedAt: {
      type: Date,
      default: null,
    },
    tokenVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
  },
  { timestamps: true },
);

guestParticipantSchema.index({ meetingId: 1, status: 1 });
guestParticipantSchema.index({ meetingId: 1, email: 1 });

const GuestParticipant = mongoose.model("GuestParticipant", guestParticipantSchema);

export default GuestParticipant;
