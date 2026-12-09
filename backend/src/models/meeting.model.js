import mongoose from "mongoose";

export const MEETING_STATUSES = ["SCHEDULED", "LIVE", "ENDED", "CANCELLED", "EXPIRED"];
export const MEETING_VISIBILITIES = ["PRIVATE", "INVITE_ONLY", "PUBLIC_AUTH"];

const meetingSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    meetingCode: {
      type: String,
      required: true,
      unique: true,
    },
    meetingLink: {
      type: String,
      required: true,
    },
    livekitRoomName: {
      type: String,
      unique: true,
      sparse: true,
    },
    scheduledStartAt: {
      type: Date,
      default: null,
    },
    scheduledEndAt: {
      type: Date,
      default: null,
    },
    actualStartedAt: {
      type: Date,
      default: null,
    },
    actualEndedAt: {
      type: Date,
      default: null,
    },
    timezone: {
      type: String,
      default: "UTC",
    },
    status: {
      type: String,
      enum: MEETING_STATUSES,
      default: "SCHEDULED",
      index: true,
    },
    visibility: {
      type: String,
      enum: MEETING_VISIBILITIES,
      default: "INVITE_ONLY",
    },
    isLocked: {
      type: Boolean,
      default: false,
    },
    activeScreenShare: {
      identity: { type: String, default: null },
      displayName: { type: String, default: "" },
      startedAt: { type: Date, default: null },
    },
    settings: {
      allowEarlyJoinMinutes: { type: Number, default: 15, min: 0, max: 120 },
      allowCoHostsToInvite: { type: Boolean, default: true },
      allowCoHostsToEdit: { type: Boolean, default: true },
      reminderMinutesBefore: { type: Number, default: 10, min: 1, max: 120 },
      allowGuestJoining: { type: Boolean, default: true },
      requireHostApproval: { type: Boolean, default: true },
      allowGuestRejoining: { type: Boolean, default: true },
      allowGuestChat: { type: Boolean, default: true },
      allowGuestMicrophone: { type: Boolean, default: true },
      allowGuestCamera: { type: Boolean, default: true },
      allowGuestScreenSharing: { type: Boolean, default: false },
      allowGuestEmail: { type: Boolean, default: true },
      maxGuests: { type: Number, default: 50, min: 1, max: 500 },
      allowParticipantScreenShare: { type: Boolean, default: true },
      allowSimultaneousScreenShare: { type: Boolean, default: false },
      allowParticipantChat: { type: Boolean, default: true },
      allowParticipantMicrophones: { type: Boolean, default: true },
      allowParticipantCameras: { type: Boolean, default: true },
      allowCoHostsToModerate: { type: Boolean, default: true },
    },
    reminderSentAt: {
      type: Date,
      default: null,
    },
    auditLog: [
      {
        action: { type: String, required: true },
        actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        at: { type: Date, default: Date.now },
        details: { type: String, default: "" },
      },
    ],
  },
  { timestamps: true },
);

meetingSchema.index({ hostId: 1, status: 1, scheduledStartAt: -1 });
meetingSchema.index({ status: 1, scheduledStartAt: 1, reminderSentAt: 1 });

const Meeting = mongoose.model("Meeting", meetingSchema);

export default Meeting;
