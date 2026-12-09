import { CronJob } from "cron";
import Meeting from "../models/meeting.model.js";
import MeetingParticipant from "../models/meetingParticipant.model.js";
import { getUserRoom, io } from "./socket.js";

/**
 * Finds scheduled meetings approaching their start time and atomically claims each
 * reminder via `reminderSentAt: null` so reminders are idempotent across restarts/instances.
 */
export async function processDueMeetingReminders({
  now = new Date(),
  maxLookaheadMinutes = 120,
  findCandidateMeetings = (upperBound) =>
    Meeting.find({
      status: "SCHEDULED",
      reminderSentAt: null,
      scheduledStartAt: { $gt: now, $lte: upperBound },
    }).lean(),
  claimMeetingReminder = (meetingId, claimedAt) =>
    Meeting.findOneAndUpdate(
      { _id: meetingId, status: "SCHEDULED", reminderSentAt: null },
      { $set: { reminderSentAt: claimedAt } },
      { new: true },
    ).lean(),
  findParticipants = (meetingId) =>
    MeetingParticipant.find({
      meetingId,
      status: { $in: ["INVITED", "ACCEPTED"] },
    })
      .select("userId")
      .lean(),
  emitReminder = (rooms, payload) => {
    if (rooms.length > 0) io.to(rooms).emit("meeting:reminder", payload);
  },
} = {}) {
  const upperBound = new Date(now.getTime() + maxLookaheadMinutes * 60_000);
  const candidates = await findCandidateMeetings(upperBound);
  let sentCount = 0;

  for (const meeting of candidates) {
    const reminderMinutes = meeting.settings?.reminderMinutesBefore ?? 10;
    const triggerAt = new Date(meeting.scheduledStartAt).getTime() - reminderMinutes * 60_000;
    if (now.getTime() < triggerAt) continue;

    const claimed = await claimMeetingReminder(meeting._id, now);
    if (!claimed) continue;

    const participants = await findParticipants(meeting._id);
    const rooms = participants.map((p) => getUserRoom(p.userId));

    emitReminder(rooms, {
      meetingId: String(meeting._id),
      title: meeting.title,
      meetingCode: meeting.meetingCode,
      meetingLink: meeting.meetingLink,
      scheduledStartAt: meeting.scheduledStartAt,
      timezone: meeting.timezone,
    });
    sentCount += 1;
  }

  return sentCount;
}

export const meetingReminderJob = new CronJob("* * * * *", async () => {
  try {
    await processDueMeetingReminders();
  } catch (error) {
    console.error("Error in meetingReminderJob:", error.message);
  }
});
