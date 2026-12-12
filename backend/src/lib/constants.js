export const CONVERSATION_TYPES = ["DIRECT", "GROUP"];
export const MAX_PINNED_MESSAGES = 10;
export const DEFAULT_MAX_GROUP_MEMBERS =
  Number.parseInt(process.env.MAX_GROUP_MEMBERS || "100", 10) || 100;
export const PERMISSION_POLICIES = ["OWNER_ONLY", "ADMINS", "ALL_MEMBERS"];
export const REMOVE_PERMISSION_POLICIES = ["OWNER_ONLY", "ADMINS"];
export const GROUP_VISIBILITIES = ["PRIVATE", "INVITE_ONLY"];
export const MEMBER_ROLES = ["OWNER", "ADMIN", "MEMBER"];

export const MESSAGE_TYPES = ["TEXT", "IMAGE", "VIDEO", "FILE", "SYSTEM"];
export const MESSAGE_STATUSES = ["SENT", "DELIVERED", "READ"];

export const JOIN_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED", "EXPIRED"];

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

export const MEETING_STATUSES = ["SCHEDULED", "LIVE", "ENDED", "CANCELLED", "EXPIRED"];
export const MEETING_VISIBILITIES = ["PRIVATE", "INVITE_ONLY", "PUBLIC_AUTH"];
export const PARTICIPANT_ROLES = ["HOST", "CO_HOST", "PARTICIPANT"];
export const PARTICIPANT_STATUSES = [
  "INVITED",
  "ACCEPTED",
  "DECLINED",
  "JOINED",
  "LEFT",
  "REMOVED",
];
export const MEETING_INVITE_STATUSES = ["PENDING", "ACCEPTED", "DECLINED", "REVOKED", "EXPIRED"];
export const MEETING_MESSAGE_SENDER_TYPES = ["USER", "GUEST"];
export const GUEST_STATUSES = [
  "PENDING",
  "WAITING",
  "ADMITTED",
  "JOINED",
  "LEFT",
  "DENIED",
  "REMOVED",
  "BLOCKED",
  "EXPIRED",
];

export function buildDirectConversationKey(userIdA, userIdB) {
  return [String(userIdA), String(userIdB)].sort().join(":");
}
