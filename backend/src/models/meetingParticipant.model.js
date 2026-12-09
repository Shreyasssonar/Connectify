import mongoose from "mongoose";

export const PARTICIPANT_ROLES = ["HOST", "CO_HOST", "PARTICIPANT"];
export const PARTICIPANT_STATUSES = [
  "INVITED",
  "ACCEPTED",
  "DECLINED",
  "JOINED",
  "LEFT",
  "REMOVED",
];

const meetingParticipantSchema = new mongoose.Schema(
  {
    meetingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Meeting",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: PARTICIPANT_ROLES,
      default: "PARTICIPANT",
    },
    status: {
      type: String,
      enum: PARTICIPANT_STATUSES,
      default: "INVITED",
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    joinedAt: {
      type: Date,
      default: null,
    },
    leftAt: {
      type: Date,
      default: null,
    },
    attendanceDurationSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true },
);

meetingParticipantSchema.index({ meetingId: 1, userId: 1 }, { unique: true });
meetingParticipantSchema.index({ userId: 1, status: 1 });

const MeetingParticipant = mongoose.model("MeetingParticipant", meetingParticipantSchema);

export default MeetingParticipant;
