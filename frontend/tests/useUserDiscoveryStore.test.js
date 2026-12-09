import test from "node:test";
import assert from "node:assert/strict";
import { useUserDiscoveryStore } from "../src/store/useUserDiscoveryStore.js";

test("useUserDiscoveryStore", async (t) => {
  t.beforeEach(() => {
    useUserDiscoveryStore.getState().clearSearch();
  });

  await t.test("clears results for empty query without calling fetcher", async () => {
    let called = false;
    useUserDiscoveryStore.setState({
      results: [{ _id: "u1", displayName: "Old" }],
      pagination: { page: 1, limit: 20, hasMore: true },
      error: "prev",
    });

    await useUserDiscoveryStore.getState().searchUsers("   ", 1, async () => {
      called = true;
      return { data: {} };
    });

    const state = useUserDiscoveryStore.getState();
    assert.equal(called, false);
    assert.deepEqual(state.results, []);
    assert.equal(state.pagination.hasMore, false);
    assert.equal(state.error, "");
  });

  await t.test("loads page 1 results and appends page 2 results", async () => {
    const calls = [];
    const mockFetcher = async (url) => {
      calls.push(url);
      if (url.includes("page=1")) {
        return {
          data: {
            users: [{ _id: "u1", username: "alice", displayName: "Alice", isOnline: true }],
            pagination: { page: 1, limit: 20, hasMore: true },
          },
        };
      }
      return {
        data: {
          users: [{ _id: "u2", username: "bob", displayName: "Bob", isOnline: false }],
          pagination: { page: 2, limit: 20, hasMore: false },
        },
      };
    };

    await useUserDiscoveryStore.getState().searchUsers("a", 1, mockFetcher);
    let state = useUserDiscoveryStore.getState();
    assert.equal(state.results.length, 1);
    assert.equal(state.pagination.hasMore, true);
    assert.equal(state.isLoading, false);

    await useUserDiscoveryStore.getState().searchUsers("a", 2, mockFetcher);
    state = useUserDiscoveryStore.getState();
    assert.equal(state.results.length, 2);
    assert.equal(state.pagination.page, 2);
    assert.equal(state.pagination.hasMore, false);
    assert.equal(calls[0], "/users/search?q=a&page=1&limit=20");
    assert.equal(calls[1], "/users/search?q=a&page=2&limit=20");
  });

  await t.test("handles error state and setSelectedProfile", async () => {
    const failingFetcher = async () => {
      throw { response: { data: { message: "Too many search requests" } } };
    };

    await useUserDiscoveryStore.getState().searchUsers("john", 1, failingFetcher);
    const state = useUserDiscoveryStore.getState();
    assert.equal(state.error, "Too many search requests");
    assert.equal(state.isLoading, false);

    const profile = { _id: "u9", displayName: "Nine" };
    useUserDiscoveryStore.getState().setSelectedProfile(profile);
    assert.deepEqual(useUserDiscoveryStore.getState().selectedProfile, profile);
  });
});
