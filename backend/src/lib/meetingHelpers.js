import crypto from "node:crypto";

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateMeetingCode() {
  const bytes = crypto.randomBytes(10);
  let raw = "";
  for (let i = 0; i < 10; i += 1) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 3)}-${raw.slice(3, 7)}-${raw.slice(7, 10)}`;
}

export function buildMeetingLink(meetingCode) {
  const base = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
  return `${base}/meetings/join/${meetingCode}`;
}

export function isValidIanaTimezone(timeZone) {
  if (typeof timeZone !== "string" || !timeZone.trim()) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timeZone.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Converts a local date ("YYYY-MM-DD") + time ("HH:mm") in an IANA timezone to a UTC Date,
 * accounting for Daylight Saving Time offsets.
 */
export function zonedDateTimeToUtc(dateStr, timeStr, timeZone) {
  const [year, month, day] = String(dateStr).split("-").map(Number);
  const [hour, minute] = String(timeStr).split(":").map(Number);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute)
  ) {
    return null;
  }

  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  if (Number.isNaN(utcGuess.getTime())) return null;

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(utcGuess).map((p) => [p.type, p.value]),
  );

  const tzAsUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour === "24" ? "0" : parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );

  const offsetMs = tzAsUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

export function parseMeetingSchedule({
  scheduledStartAt,
  scheduledEndAt,
  date,
  startTime,
  endTime,
  timezone = "UTC",
  now = new Date(),
}) {
  if (!isValidIanaTimezone(timezone)) {
    return { error: "Invalid IANA timezone" };
  }

  let startUtc;
  let endUtc;

  if (date && startTime && endTime) {
    startUtc = zonedDateTimeToUtc(date, startTime, timezone);
    endUtc = zonedDateTimeToUtc(date, endTime, timezone);
  } else if (scheduledStartAt && scheduledEndAt) {
    startUtc = new Date(scheduledStartAt);
    endUtc = new Date(scheduledEndAt);
  } else {
    return { error: "Provide scheduled start and end date/time" };
  }

  if (!startUtc || !endUtc || Number.isNaN(startUtc.getTime()) || Number.isNaN(endUtc.getTime())) {
    return { error: "Invalid start or end date/time" };
  }

  if (startUtc.getTime() < now.getTime() - 60_000) {
    return { error: "Scheduled start time cannot be in the past" };
  }

  if (endUtc.getTime() <= startUtc.getTime()) {
    return { error: "End time must be after start time" };
  }

  return { startUtc, endUtc, timezone: timezone.trim() };
}

export function canEditMeeting(meeting, participant) {
  if (!participant) return false;
  if (participant.role === "HOST") return true;
  if (participant.role === "CO_HOST") {
    return meeting?.settings?.allowCoHostsToEdit !== false;
  }
  return false;
}

export function canInviteToMeeting(meeting, participant) {
  if (!participant) return false;
  if (participant.role === "HOST") return true;
  if (participant.role === "CO_HOST") {
    return meeting?.settings?.allowCoHostsToInvite !== false;
  }
  return false;
}
