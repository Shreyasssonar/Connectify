import { create } from "zustand";
import toast from "react-hot-toast";
import { axiosInstance } from "../lib/axios.js";
import { useAuthStore } from "./useAuthStore.js";

export function dedupeMeetingsById(list = []) {
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const id = item?._id || item?.id;
    if (!id) continue;
    const key = String(id);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function upsertMeetingInList(list = [], meeting) {
  if (!meeting?._id) return list;
  const targetId = String(meeting._id);
  const exists = list.some((m) => String(m._id) === targetId);
  const next = exists
    ? list.map((m) => (String(m._id) === targetId ? meeting : m))
    : [meeting, ...list];
  return dedupeMeetingsById(next);
}

export const useMeetingStore = create((set, get) => ({
  meetings: [],
  activeMeeting: null,
  activeFilter: "upcoming",
  pagination: { page: 1, limit: 20, total: 0, hasMore: false },
  isMeetingsLoading: false,
  isSubmitting: false,
  isInstantModalOpen: false,
  isScheduleModalOpen: false,
  editingMeeting: null,

  setInstantModalOpen: (open) =>
    set((state) => ({
      isInstantModalOpen: typeof open === "boolean" ? open : !state.isInstantModalOpen,
    })),

  setScheduleModalOpen: (open, editingMeeting = null) =>
    set((state) => ({
      isScheduleModalOpen: typeof open === "boolean" ? open : !state.isScheduleModalOpen,
      editingMeeting: open === false ? null : editingMeeting,
    })),

  setActiveFilter: (activeFilter) => set({ activeFilter }),

  fetchMeetings: async (filter = get().activeFilter, page = 1) => {
    set({ isMeetingsLoading: true, activeFilter: filter });
    try {
      const res = await axiosInstance.get(`/meetings?filter=${filter}&page=${page}&limit=20`);
      const incoming = res.data?.meetings || [];
      set((state) => ({
        meetings:
          page > 1 ? dedupeMeetingsById([...state.meetings, ...incoming]) : dedupeMeetingsById(incoming),
        pagination: res.data?.pagination || { page: 1, limit: 20, total: 0, hasMore: false },
      }));
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to load meetings");
    } finally {
      set({ isMeetingsLoading: false });
    }
  },

  fetchMeetingById: async (meetingId) => {
    if (!meetingId) return null;
    set({ isMeetingsLoading: true });
    try {
      const res = await axiosInstance.get(`/meetings/${meetingId}`);
      set({ activeMeeting: res.data });
      return res.data;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to load meeting details");
      return null;
    } finally {
      set({ isMeetingsLoading: false });
    }
  },

  validateMeetingByCode: async (meetingCode) => {
    const res = await axiosInstance.get(`/meetings/join/${encodeURIComponent(meetingCode)}`);
    return res.data;
  },

  createInstantMeeting: async (payload = {}) => {
    set({ isSubmitting: true });
    try {
      const res = await axiosInstance.post("/meetings/instant", payload);
      const meeting = res.data;
      set((state) => ({
        meetings: upsertMeetingInList(state.meetings, meeting),
        activeMeeting: meeting,
        isInstantModalOpen: false,
      }));
      toast.success("Instant meeting started");
      return meeting;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to start instant meeting");
      return null;
    } finally {
      set({ isSubmitting: false });
    }
  },

  createScheduledMeeting: async (payload) => {
    set({ isSubmitting: true });
    try {
      const res = await axiosInstance.post("/meetings", payload);
      const meeting = res.data;
      set((state) => ({
        meetings: upsertMeetingInList(state.meetings, meeting),
        isScheduleModalOpen: false,
        editingMeeting: null,
      }));
      toast.success("Meeting scheduled");
      return meeting;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to schedule meeting");
      return null;
    } finally {
      set({ isSubmitting: false });
    }
  },

  updateMeeting: async (meetingId, payload) => {
    set({ isSubmitting: true });
    try {
      const res = await axiosInstance.patch(`/meetings/${meetingId}`, payload);
      const updated = res.data;
      set((state) => ({
        meetings: state.meetings.map((m) => (String(m._id) === String(meetingId) ? updated : m)),
        activeMeeting:
          String(state.activeMeeting?._id) === String(meetingId) ? updated : state.activeMeeting,
        isScheduleModalOpen: false,
        editingMeeting: null,
      }));
      toast.success("Meeting updated");
      return updated;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update meeting");
      return null;
    } finally {
      set({ isSubmitting: false });
    }
  },

  inviteParticipants: async (meetingId, payload) => {
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/invitations`, payload);
      const updated = res.data?.meeting;
      if (updated) {
        set((state) => ({
          meetings: state.meetings.map((m) => (String(m._id) === String(meetingId) ? updated : m)),
          activeMeeting:
            String(state.activeMeeting?._id) === String(meetingId) ? updated : state.activeMeeting,
        }));
      }
      toast.success("Invitations updated");
      return res.data;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to invite participants");
      return null;
    }
  },

  acceptInvitation: async (meetingId) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/accept`);
      toast.success("Invitation accepted");
      get().fetchMeetings();
      if (String(get().activeMeeting?._id) === String(meetingId)) {
        get().fetchMeetingById(meetingId);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to accept invitation");
    }
  },

  declineInvitation: async (meetingId) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/decline`);
      toast("Invitation declined");
      get().fetchMeetings();
      if (String(get().activeMeeting?._id) === String(meetingId)) {
        get().fetchMeetingById(meetingId);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to decline invitation");
    }
  },

  joinMeeting: async (meetingId) => {
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/join`);
      const updated = res.data;
      set((state) => ({
        meetings: state.meetings.map((m) => (String(m._id) === String(meetingId) ? updated : m)),
        activeMeeting: updated,
      }));
      toast.success("Joined meeting");
      return updated;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to join meeting");
      return null;
    }
  },

  leaveMeeting: async (meetingId) => {
    try {
      await axiosInstance.post(`/meetings/${meetingId}/leave`);
      toast("Left meeting");
      get().fetchMeetingById(meetingId);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to leave meeting");
    }
  },

  endMeeting: async (meetingId) => {
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/end`);
      const updated = res.data;
      set((state) => ({
        meetings: state.meetings.map((m) => (String(m._id) === String(meetingId) ? updated : m)),
        activeMeeting:
          String(state.activeMeeting?._id) === String(meetingId) ? updated : state.activeMeeting,
      }));
      toast.success("Meeting ended");
      return updated;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to end meeting");
      return null;
    }
  },

  cancelMeeting: async (meetingId) => {
    try {
      const res = await axiosInstance.post(`/meetings/${meetingId}/cancel`);
      const updated = res.data;
      set((state) => ({
        meetings: state.meetings.map((m) => (String(m._id) === String(meetingId) ? updated : m)),
        activeMeeting:
          String(state.activeMeeting?._id) === String(meetingId) ? updated : state.activeMeeting,
      }));
      toast.success("Meeting cancelled");
      return updated;
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to cancel meeting");
      return null;
    }
  },

  updateParticipantRole: async (meetingId, userId, role) => {
    try {
      const res = await axiosInstance.patch(`/meetings/${meetingId}/participants/${userId}/role`, {
        role,
      });
      set({ activeMeeting: res.data });
      toast.success(`Role updated to ${role}`);
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update role");
    }
  },

  removeParticipant: async (meetingId, userId) => {
    try {
      const res = await axiosInstance.delete(`/meetings/${meetingId}/participants/${userId}`);
      set({ activeMeeting: res.data });
      toast.success("Participant removed");
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to remove participant");
    }
  },

  subscribeToMeetingEvents: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;

    const events = [
      "meeting:created",
      "meeting:updated",
      "meeting:cancelled",
      "meeting:started",
      "meeting:ended",
      "meeting:invitation-received",
      "meeting:invitation-updated",
      "meeting:participant-joined",
      "meeting:participant-left",
      "meeting:participant-removed",
      "meeting:participant-role-updated",
      "meeting:reminder",
    ];
    events.forEach((ev) => socket.off(ev));

    const upsertMeeting = (meeting) => {
      if (!meeting?._id) return;
      set((state) => ({
        meetings: upsertMeetingInList(state.meetings, meeting),
        activeMeeting:
          String(state.activeMeeting?._id) === String(meeting._id)
            ? meeting
            : state.activeMeeting,
      }));
    };

    socket.on("meeting:created", upsertMeeting);
    socket.on("meeting:updated", (m) => {
      upsertMeeting(m);
      toast(`Meeting updated: ${m?.title || ""}`);
    });
    socket.on("meeting:started", upsertMeeting);
    socket.on("meeting:ended", (m) => {
      upsertMeeting(m);
      toast(`Meeting ended: ${m?.title || ""}`);
    });
    socket.on("meeting:cancelled", (m) => {
      upsertMeeting(m);
      toast.error(`Meeting cancelled: ${m?.title || ""}`);
    });
    socket.on("meeting:invitation-received", (payload) => {
      toast(`Meeting invitation: ${payload?.title || "New meeting"}`);
      get().fetchMeetings();
    });
    socket.on("meeting:invitation-updated", (payload) => {
      if (String(get().activeMeeting?._id) === String(payload?.meetingId)) {
        get().fetchMeetingById(payload.meetingId);
      }
    });
    socket.on("meeting:participant-joined", (payload) => {
      if (payload?.meeting) upsertMeeting(payload.meeting);
    });
    socket.on("meeting:participant-left", (payload) => {
      if (String(get().activeMeeting?._id) === String(payload?.meetingId)) {
        get().fetchMeetingById(payload.meetingId);
      }
    });
    socket.on("meeting:participant-removed", (payload) => {
      const authUserId = useAuthStore.getState().authUser?._id;
      if (authUserId && String(payload?.removedUserId) === String(authUserId)) {
        set((state) => ({
          meetings: state.meetings.filter((m) => String(m._id) !== String(payload.meetingId)),
          activeMeeting:
            String(state.activeMeeting?._id) === String(payload.meetingId)
              ? null
              : state.activeMeeting,
        }));
        toast.error("You were removed from the meeting");
        return;
      }
      if (payload?.meeting) upsertMeeting(payload.meeting);
    });
    socket.on("meeting:participant-role-updated", (payload) => {
      if (payload?.meeting) upsertMeeting(payload.meeting);
    });
    socket.on("meeting:reminder", (payload) => {
      toast(`Reminder: "${payload?.title || "Meeting"}" is starting soon`);
    });
  },

  unsubscribeFromMeetingEvents: () => {
    const socket = useAuthStore.getState().socket;
    if (!socket) return;
    [
      "meeting:created",
      "meeting:updated",
      "meeting:cancelled",
      "meeting:started",
      "meeting:ended",
      "meeting:invitation-received",
      "meeting:invitation-updated",
      "meeting:participant-joined",
      "meeting:participant-left",
      "meeting:participant-removed",
      "meeting:participant-role-updated",
      "meeting:reminder",
    ].forEach((ev) => socket.off(ev));
  },
}));
