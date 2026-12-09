import mongoose from "mongoose";

export const MEETING_MESSAGE_SENDER_TYPES = ["USER", "GUEST"];

const meetingMessageSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      required: true,
      index: true,
    },
    senderType: {
      type: String,
      enum: MEETING_MESSAGE_SENDER_TYPES,
      required: true,
    },
    senderId: {
      type: String,
      required: true,
    },
    senderDisplayName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    editedAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true },
);

meetingMessageSchema.index({ meetingId: 1, createdAt: -1 });

const MeetingMessage = mongoose.model("MeetingMessage", meetingMessageSchema);

export default MeetingMessage;
