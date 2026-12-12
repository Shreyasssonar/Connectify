const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
  "audio/mp4",
];

export function isAudioRecordingSupported() {
  return Boolean(
    typeof window !== "undefined" &&
      typeof MediaRecorder !== "undefined" &&
      navigator?.mediaDevices?.getUserMedia,
  );
}

export function selectSupportedAudioMimeType(mediaRecorderClass = globalThis.MediaRecorder) {
  if (!mediaRecorderClass || typeof mediaRecorderClass.isTypeSupported !== "function") {
    return "";
  }
  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    if (mediaRecorderClass.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return "";
}

export function getExtensionForMimeType(mimeType = "") {
  const base = String(mimeType).split(";")[0].trim().toLowerCase();
  switch (base) {
    case "audio/ogg":
      return "ogg";
    case "audio/mp4":
    case "audio/x-m4a":
      return "m4a";
    case "audio/mpeg":
    case "audio/mp3":
      return "mp3";
    case "audio/wav":
    case "audio/x-wav":
      return "wav";
    case "audio/webm":
    default:
      return "webm";
  }
}

export function createAudioFileFromChunks(chunks, mimeType = "") {
  const validChunks = (chunks || []).filter((c) => c && c.size > 0);
  if (validChunks.length === 0) {
    return null;
  }
  const resolvedType = mimeType || validChunks[0]?.type || "audio/webm";
  const blob = new Blob(validChunks, { type: resolvedType });
  if (blob.size === 0) {
    return null;
  }
  const ext = getExtensionForMimeType(resolvedType);
  return new File([blob], `voice-note-${Date.now()}.${ext}`, {
    type: resolvedType,
  });
}

export function formatAudioDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function mapMicrophoneError(error) {
  const name = error?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Microphone permission denied. Please allow microphone access in your browser.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone device found.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Microphone is currently in use by another application.";
  }
  return "Unable to access microphone.";
}
