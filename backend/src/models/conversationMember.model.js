import mongoose from "mongoose";

export const MEMBER_ROLES = ["OWNER", "ADMIN", "MEMBER"];

const conversationMemberSchema = new mongoose.Schema(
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
    role: {
      type: String,
      enum: MEMBER_ROLES,
      default: "MEMBER",
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    lastReadAt: {
      type: Date,
      default: Date.now,
    },
    isMuted: {
      type: Boolean,
      default: false,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

conversationMemberSchema.index({ conversationId: 1, userId: 1 }, { unique: true });
conversationMemberSchema.index({ userId: 1, isActive: 1 });
// Enforce at most one active OWNER per conversation at the database level.
conversationMemberSchema.index(
  { conversationId: 1 },
  {
    unique: true,
    partialFilterExpression: { role: "OWNER", isActive: true },
  },
);

const ConversationMember = mongoose.model("ConversationMember", conversationMemberSchema);

export default ConversationMember;
