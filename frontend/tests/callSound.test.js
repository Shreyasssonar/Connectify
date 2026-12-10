import test from "node:test";
import assert from "node:assert/strict";
import { createCallSoundManager } from "../src/lib/callSound.js";

function createMockAudioContext() {
  let stopCount = 0;
  let startCount = 0;
  let closeCount = 0;

  return {
    get stats() {
      return { startCount, stopCount, closeCount };
    },
    state: "running",
    currentTime: 0,
    destination: {},
    resume: async () => {},
    close: async () => {
      closeCount += 1;
    },
    createOscillator: () => ({
      type: "sine",
      frequency: { setValueAtTime: () => {} },
      connect: () => {},
      start: () => {
        startCount += 1;
      },
      stop: () => {
        stopCount += 1;
      },
      disconnect: () => {},
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: () => {},
        exponentialRampToValueAtTime: () => {},
      },
      connect: () => {},
      disconnect: () => {},
    }),
  };
}

test("callSound centralized ringtone manager", async (t) => {
  await t.test("starts ringing once, prevents duplicates, and stops cleanly", () => {
    const mockCtx = createMockAudioContext();
    const sound = createCallSoundManager(() => mockCtx);

    assert.equal(sound.isRingtonePlaying(), false);
    assert.equal(sound.startIncomingCallRing(), true);
    assert.equal(sound.isRingtonePlaying(), true);

    // Duplicate startIncomingCallRing call must not start a second ring loop
    assert.equal(sound.startIncomingCallRing(), false);
    assert.equal(mockCtx.stats.startCount, 2); // 1 ring pulse = 2 tones

    sound.stopIncomingCallRing();
    assert.equal(sound.isRingtonePlaying(), false);
    assert.ok(mockCtx.stats.stopCount >= 2);

    sound.cleanup();
    assert.equal(mockCtx.stats.closeCount, 1);
  });

  await t.test("handles missing AudioContext / autoplay restrictions gracefully", () => {
    const sound = createCallSoundManager(() => {
      throw new Error("NotAllowedError");
    });

    assert.equal(sound.startIncomingCallRing(), true);
    assert.equal(sound.isRingtonePlaying(), true);
    sound.stopIncomingCallRing();
    assert.equal(sound.isRingtonePlaying(), false);
    sound.cleanup();
  });
});
