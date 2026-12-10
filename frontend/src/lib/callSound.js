function getDefaultAudioContextClass() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

export function createCallSoundManager(createAudioContext) {
  let audioCtx = null;
  let ringInterval = null;
  let activeNodes = [];
  let isRinging = false;

  function stopActiveNodes() {
    for (const node of activeNodes) {
      try {
        if (typeof node.stop === "function") node.stop();
        if (typeof node.disconnect === "function") node.disconnect();
      } catch {
        // Ignore already-stopped AudioNode errors
      }
    }
    activeNodes = [];
  }

  function ensureContext() {
    if (audioCtx) return audioCtx;
    if (typeof createAudioContext === "function") {
      try {
        audioCtx = createAudioContext();
        return audioCtx;
      } catch {
        return null;
      }
    }
    const AudioCtx = getDefaultAudioContextClass();
    if (!AudioCtx) return null;
    try {
      audioCtx = new AudioCtx();
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playRingPulse() {
    const ctx = ensureContext();
    if (!ctx || !isRinging) return;

    try {
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        Promise.resolve(ctx.resume()).catch(() => {});
      }

      const now = ctx.currentTime || 0;
      const pulseOffsets = [0, 0.28];

      for (const offset of pulseOffsets) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, now + offset);

        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.08, now + offset + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.22);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.24);
        activeNodes.push(osc, gain);
      }
    } catch {
      // Handle browser autoplay restrictions gracefully without throwing
    }
  }

  function startIncomingCallRing() {
    if (isRinging) return false;
    isRinging = true;
    playRingPulse();
    ringInterval = setInterval(playRingPulse, 2200);
    return true;
  }

  function stopIncomingCallRing() {
    if (!isRinging && !ringInterval && activeNodes.length === 0) return;
    isRinging = false;
    if (ringInterval) {
      clearInterval(ringInterval);
      ringInterval = null;
    }
    stopActiveNodes();
  }

  function cleanup() {
    stopIncomingCallRing();
    if (audioCtx && typeof audioCtx.close === "function") {
      Promise.resolve(audioCtx.close()).catch(() => {});
    }
    audioCtx = null;
  }

  function isRingtonePlaying() {
    return isRinging;
  }

  return {
    startIncomingCallRing,
    stopIncomingCallRing,
    cleanup,
    isRingtonePlaying,
  };
}

export const callSound = createCallSoundManager();
