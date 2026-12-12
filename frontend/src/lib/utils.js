export function formatMessageTime(date) {
  return new Date(date).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

export const DELETE_FOR_EVERYONE_WINDOW_MS = 5 * 60 * 1000;

export function canDeleteMessageForEveryone(message, nowMs = Date.now()) {
  if (!message || message.role !== "me" || message.deletedAt || !message.createdAt) {
    return false;
  }
  const createdMs = new Date(message.createdAt).getTime();
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs <= DELETE_FOR_EVERYONE_WINDOW_MS;
}
