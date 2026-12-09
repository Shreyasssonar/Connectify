import mongoose from "mongoose";

export const MEETING_INVITE_STATUSES = ["PENDING", "ACCEPTED", "DECLINED", "REVOKED", "EXPIRED"];

const meetingInvitationSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      required: true,
      index: true,
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    tokenHash: {
      type: String,
      unique: true,
      sparse: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: MEETING_INVITE_STATUSES,
      default: "PENDING",
    },
    emailDeliveryStatus: {
      type: String,
      enum: ["NOT_CONFIGURED", "SHARE_LINK_ONLY"],
      default: "SHARE_LINK_ONLY",
    },
    type: {
      type: String,
      enum: ["EMAIL", "GUEST_LINK"],
      default: "EMAIL",
    },
    maxUses: {
      type: Number,
      default: null,
      min: 1,
    },
    useCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  { timestamps: true },
);

meetingInvitationSchema.index({ meetingId: 1, email: 1 });

const MeetingInvitation = mongoose.model("MeetingInvitation", meetingInvitationSchema);

export default MeetingInvitation;
