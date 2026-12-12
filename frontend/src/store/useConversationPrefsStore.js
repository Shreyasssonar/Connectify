import { create } from "zustand";

const STORAGE_KEY = "connectify-conversation-prefs";

function readPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds : [],
      mutedIds: Array.isArray(parsed.mutedIds) ? parsed.mutedIds : [],
      blockedUserIds: Array.isArray(parsed.blockedUserIds) ? parsed.blockedUserIds : [],
    };
  } catch {
    return { pinnedIds: [], mutedIds: [], blockedUserIds: [] };
  }
}

function writePrefs(prefs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function toggleInList(list, id) {
  const strId = String(id);
  return list.some((item) => String(item) === strId)
    ? list.filter((item) => String(item) !== strId)
    : [strId, ...list];
}

const initial = readPrefs();

export const useConversationPrefsStore = create((set, get) => ({
  pinnedIds: initial.pinnedIds,
  mutedIds: initial.mutedIds,
  blockedUserIds: initial.blockedUserIds,

  togglePin: (conversationId) => {
    if (!conversationId) return false;
    const pinnedIds = toggleInList(get().pinnedIds, conversationId);
    const next = {
      pinnedIds,
      mutedIds: get().mutedIds,
      blockedUserIds: get().blockedUserIds,
    };
    writePrefs(next);
    set({ pinnedIds });
    return pinnedIds.includes(String(conversationId));
  },

  toggleMute: (conversationId) => {
    if (!conversationId) return false;
    const mutedIds = toggleInList(get().mutedIds, conversationId);
    const next = {
      pinnedIds: get().pinnedIds,
      mutedIds,
      blockedUserIds: get().blockedUserIds,
    };
    writePrefs(next);
    set({ mutedIds });
    return mutedIds.includes(String(conversationId));
  },

  toggleBlockUser: (userId) => {
    if (!userId) return false;
    const blockedUserIds = toggleInList(get().blockedUserIds, userId);
    const next = {
      pinnedIds: get().pinnedIds,
      mutedIds: get().mutedIds,
      blockedUserIds,
    };
    writePrefs(next);
    set({ blockedUserIds });
    return blockedUserIds.includes(String(userId));
  },
}));
