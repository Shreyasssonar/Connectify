import mongoose from "mongoose";

export const CALL_TYPES = ["AUDIO", "VIDEO"];
export const CALL_STATUSES = [
  "INITIATING",
  "RINGING",
  "ACCEPTED",
  "REJECTED",
  "CANCELLED",
  "BUSY",
  "MISSED",
  "ENDED",
  "FAILED",
];

const callSessionSchema = new mongoose.Schema(
  {
    callId: {
      type: String,
      required: true,
      unique: true,
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
      index: true,
    },
    callerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    callType: {
      type: String,
      enum: CALL_TYPES,
      required: true,
    },
    status: {
      type: String,
      enum: CALL_STATUSES,
      default: "INITIATING",
      index: true,
    },
    startedAt: {
      type: Date,
      default: Date.now,
    },
    acceptedAt: {
      type: Date,
      default: null,
    },
    endedAt: {
      type: Date,
      default: null,
    },
    duration: {
      type: Number,
      default: 0,
      min: 0,
    },
    endedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    failureReason: {
      type: String,
      default: "",
    },
  },
  { timestamps: true },
);

callSessionSchema.index({ callerId: 1, createdAt: -1 });
callSessionSchema.index({ recipientId: 1, createdAt: -1 });
callSessionSchema.index({ conversationId: 1, createdAt: -1 });

const CallSession = mongoose.model("CallSession", callSessionSchema);

export default CallSession;
