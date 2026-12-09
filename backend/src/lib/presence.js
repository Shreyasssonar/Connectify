export function getUserRoom(userId) {
  return `user:${String(userId)}`;
}

/**
 * Tracks active Socket.IO connections per authenticated MongoDB user ID.
 * Supports multiple simultaneous tabs/devices per user without premature offline events.
 */
export class PresenceManager {
  constructor() {
    /** @type {Map<string, Set<string>>} */
    this.userSockets = new Map();
  }

  /**
   * Registers a socket for a user.
   * @returns {boolean} true if this is the user's first active socket (transitioned offline -> online)
   */
  addSocket(userId, socketId) {
    const key = String(userId);
    let sockets = this.userSockets.get(key);
    const wasOffline = !sockets || sockets.size === 0;

    if (!sockets) {
      sockets = new Set();
      this.userSockets.set(key, sockets);
    }

    sockets.add(socketId);
    return wasOffline;
  }

  /**
   * Unregisters a socket for a user.
   * @returns {boolean} true if this was the user's last active socket (transitioned online -> offline)
   */
  removeSocket(userId, socketId) {
    const key = String(userId);
    const sockets = this.userSockets.get(key);
    if (!sockets) return false;

    sockets.delete(socketId);
    if (sockets.size === 0) {
      this.userSockets.delete(key);
      return true;
    }

    return false;
  }

  /**
   * @returns {string[]} All currently online user IDs
   */
  getOnlineUserIds() {
    return Array.from(this.userSockets.keys());
  }

  isUserOnline(userId) {
    const sockets = this.userSockets.get(String(userId));
    return Boolean(sockets && sockets.size > 0);
  }

  getUserSocketCount(userId) {
    return this.userSockets.get(String(userId))?.size ?? 0;
  }

  clear() {
    this.userSockets.clear();
  }
}
