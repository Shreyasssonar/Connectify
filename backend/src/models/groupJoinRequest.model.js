import mongoose from "mongoose";

export const JOIN_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "EXPIRED"];

const groupJoinRequestSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    invitationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GroupInvitation",
      default: null,
    },
    status: {
      type: String,
      enum: JOIN_REQUEST_STATUSES,
      default: "PENDING",
    },
    message: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  },
  { timestamps: true },
);

groupJoinRequestSchema.index(
  { conversationId: 1, userId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: "PENDING" },
  },
);
groupJoinRequestSchema.index({ conversationId: 1, status: 1, createdAt: -1 });

const GroupJoinRequest = mongoose.model("GroupJoinRequest", groupJoinRequestSchema);

export default GroupJoinRequest;
