import { create } from "zustand";
import { axiosInstance } from "../lib/axios.js";

export const useUserDiscoveryStore = create((set, get) => ({
  query: "",
  results: [],
  pagination: { page: 1, limit: 20, hasMore: false },
  isLoading: false,
  error: "",
  selectedProfile: null,

  setQuery: (query) => set({ query }),
  setSelectedProfile: (selectedProfile) => set({ selectedProfile }),

  searchUsers: async (q, page = 1, fetcher = axiosInstance.get) => {
    const trimmed = String(q || "").trim();
    if (!trimmed) {
      set({
        results: [],
        pagination: { page: 1, limit: 20, hasMore: false },
        isLoading: false,
        error: "",
      });
      return;
    }

    set({ isLoading: true, error: "" });
    try {
      const params = new URLSearchParams({
        q: trimmed,
        page: String(page),
        limit: "20",
      });
      const res = await fetcher(`/users/search?${params.toString()}`);
      const incoming = res.data?.users || [];
      set((state) => ({
        results: page === 1 ? incoming : [...state.results, ...incoming],
        pagination: res.data?.pagination || { page, limit: 20, hasMore: false },
      }));
    } catch (error) {
      set({
        error: error.response?.data?.message || "Failed to search users",
        results: page === 1 ? [] : get().results,
      });
    } finally {
      set({ isLoading: false });
    }
  },

  clearSearch: () =>
    set({
      query: "",
      results: [],
      pagination: { page: 1, limit: 20, hasMore: false },
      isLoading: false,
      error: "",
      selectedProfile: null,
    }),
}));
