import mongoose from "mongoose";

export const CONVERSATION_TYPES = ["DIRECT", "GROUP"];
export const MAX_PINNED_MESSAGES = 10;
export const DEFAULT_MAX_GROUP_MEMBERS = Number.parseInt(process.env.MAX_GROUP_MEMBERS || "100", 10) || 100;
export const PERMISSION_POLICIES = ["OWNER_ONLY", "ADMINS", "ALL_MEMBERS"];
export const REMOVE_PERMISSION_POLICIES = ["OWNER_ONLY", "ADMINS"];
export const GROUP_VISIBILITIES = ["PRIVATE", "INVITE_ONLY"];

export function buildDirectConversationKey(userIdA, userIdB) {
  return [String(userIdA), String(userIdB)].sort().join(":");
}

const conversationSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: CONVERSATION_TYPES,
      required: true,
      default: "DIRECT",
    },
    // Canonical sorted key ("<id1>:<id2>") for DIRECT conversations to prevent duplicates atomically.
    directKey: {
      type: String,
      default: undefined,
    },
    name: {
      type: String,
      trim: true,
      default: "",
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
    avatar: {
      type: String,
      default: "",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    admins: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
    lastMessageAt: {
      type: Date,
      default: null,
    },
    pinnedMessages: [
      {
        messageId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Message",
          required: true,
        },
        pinnedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        pinnedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    settings: {
      allowMemberMessages: { type: Boolean, default: true },
      allowMemberInvites: { type: Boolean, default: false },
      whoCanEditInfo: { type: String, enum: PERMISSION_POLICIES, default: "ADMINS" },
      whoCanAddMembers: { type: String, enum: PERMISSION_POLICIES, default: "ADMINS" },
      whoCanRemoveMembers: { type: String, enum: REMOVE_PERMISSION_POLICIES, default: "ADMINS" },
      whoCanPinMessages: { type: String, enum: PERMISSION_POLICIES, default: "ADMINS" },
      visibility: { type: String, enum: GROUP_VISIBILITIES, default: "INVITE_ONLY" },
      requireApproval: { type: Boolean, default: false },
    },
    maxMembers: {
      type: Number,
      default: DEFAULT_MAX_GROUP_MEMBERS,
      min: 2,
      max: 1000,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

conversationSchema.index({ directKey: 1 }, { unique: true, sparse: true });
conversationSchema.index({ isActive: 1, lastMessageAt: -1, updatedAt: -1 });

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;
