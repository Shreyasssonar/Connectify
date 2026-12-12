import { create } from "zustand";

const STORAGE_KEY = "connectify-saved-messages";

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStored(items) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export const useSavedMessagesStore = create((set, get) => ({
  savedMessages: readStored(),

  isSaved: (messageId) =>
    get().savedMessages.some((item) => String(item._id) === String(messageId)),

  toggleSaveMessage: (message, conversationMeta = {}) => {
    if (!message?._id) return false;
    const current = get().savedMessages;
    const exists = current.some((item) => String(item._id) === String(message._id));

    let next;
    if (exists) {
      next = current.filter((item) => String(item._id) !== String(message._id));
    } else {
      const entry = {
        _id: message._id,
        conversationId: message.conversationId || conversationMeta.conversationId || "",
        conversationName: conversationMeta.conversationName || "Conversation",
        senderName: message.senderId?.fullName || conversationMeta.senderName || "Member",
        senderAvatar: message.senderId?.profilePic || "",
        text: message.text || "",
        image: message.image || "",
        video: message.video || "",
        createdAt: message.createdAt || new Date().toISOString(),
        savedAt: new Date().toISOString(),
      };
      next = [entry, ...current];
    }

    writeStored(next);
    set({ savedMessages: next });
    return !exists;
  },

  removeSavedMessage: (messageId) => {
    const next = get().savedMessages.filter((item) => String(item._id) !== String(messageId));
    writeStored(next);
    set({ savedMessages: next });
  },
}));
