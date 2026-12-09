import mongoose from "mongoose";

const groupInvitationSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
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
    isRevoked: {
      type: Boolean,
      default: false,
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

groupInvitationSchema.index({ conversationId: 1, isRevoked: 1, expiresAt: -1 });

const GroupInvitation = mongoose.model("GroupInvitation", groupInvitationSchema);

export default GroupInvitation;
