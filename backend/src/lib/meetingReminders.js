import { CronJob } from "cron";
import prisma from "./prisma.js";
import { getUserRoom, io } from "./socket.js";

/**
 * Finds scheduled meetings approaching their start time and atomically claims each
 * reminder via `reminderSentAt: null` so reminders are idempotent across restarts/instances.
 */
export async function processDueMeetingReminders({
  now = new Date(),
  maxLookaheadMinutes = 120,
  findCandidateMeetings = (upperBound) =>
    prisma.meeting.findMany({
      where: {
        status: "SCHEDULED",
        reminderSentAt: null,
        scheduledStartAt: { gt: now, lte: upperBound },
      },
    }),
  claimMeetingReminder = async (meetingId, claimedAt) => {
    const res = await prisma.meeting.updateMany({
      where: { id: meetingId, status: "SCHEDULED", reminderSentAt: null },
      data: { reminderSentAt: claimedAt },
    });
    if (res.count === 0) return null;
    return prisma.meeting.findUnique({ where: { id: meetingId } });
  },
  findParticipants = (meetingId) =>
    prisma.meetingParticipant.findMany({
      where: {
        meetingId,
        status: { in: ["INVITED", "ACCEPTED"] },
      },
      select: { userId: true },
    }),
  emitReminder = (rooms, payload) => {
    if (rooms.length > 0) io.to(rooms).emit("meeting:reminder", payload);
  },
} = {}) {
  const upperBound = new Date(now.getTime() + maxLookaheadMinutes * 60_000);
  const candidates = await findCandidateMeetings(upperBound);
  let sentCount = 0;

  for (const meeting of candidates) {
    const meetingId = meeting._id || meeting.id;
    const reminderMinutes = meeting.settings?.reminderMinutesBefore ?? 10;
    const triggerAt = new Date(meeting.scheduledStartAt).getTime() - reminderMinutes * 60_000;
    if (now.getTime() < triggerAt) continue;

    const claimed = await claimMeetingReminder(meetingId, now);
    if (!claimed) continue;

    const participants = await findParticipants(meetingId);
    const rooms = participants.map((p) => getUserRoom(p.userId));

    emitReminder(rooms, {
      meetingId: String(meetingId),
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
