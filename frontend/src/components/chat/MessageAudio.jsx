import { AlertCircleIcon, LoaderIcon, PauseIcon, PlayIcon, RotateCcwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatAudioDuration } from "../../lib/audioRecorder";

export function MessageAudio({ src, duration: initialDuration = null, isOwnMessage = false }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    typeof initialDuration === "number" && initialDuration > 0 ? initialDuration : 0,
  );

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return undefined;

    const onLoadedMetadata = () => {
      setIsLoading(false);
      setHasError(false);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    const onCanPlay = () => setIsLoading(false);
    const onTimeUpdate = () => setCurrentTime(el.currentTime || 0);
    const onEnded = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };
    const onError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      setHasError(true);
    };

    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("ended", onEnded);
    el.addEventListener("error", onError);

    return () => {
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("error", onError);
    };
  }, [src]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || hasError) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setHasError(true);
      }
    }
  };

  const handleSeek = (e) => {
    const el = audioRef.current;
    if (!el || !duration) return;
    const nextTime = Number(e.target.value);
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleRetry = () => {
    const el = audioRef.current;
    if (!el) return;
    setHasError(false);
    setIsLoading(true);
    el.load();
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={[
        "flex w-full min-w-[210px] max-w-[320px] items-center gap-2.5 rounded-[10px] px-2.5 py-2",
        isOwnMessage
          ? "bg-black/20 text-white"
          : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)]",
      ].join(" ")}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

      {hasError ? (
        <div className="flex flex-1 items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[var(--status-live)]">
            <AlertCircleIcon className="size-4 shrink-0" />
            <span>Audio unavailable</span>
          </span>
          <button
            type="button"
            onClick={handleRetry}
            aria-label="Retry loading audio"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium hover:bg-white/10"
          >
            <RotateCcwIcon className="size-3" />
            Retry
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={togglePlay}
            disabled={isLoading}
            aria-label={isPlaying ? "Pause voice message" : "Play voice message"}
            className={[
              "flex size-8 shrink-0 items-center justify-center rounded-full transition-colors duration-150",
              isOwnMessage
                ? "bg-white/20 text-white hover:bg-white/30"
                : "bg-[var(--accent-primary)] text-white hover:brightness-110",
            ].join(" ")}
          >
            {isLoading ? (
              <LoaderIcon className="size-4 animate-spin" />
            ) : isPlaying ? (
              <PauseIcon className="size-4" />
            ) : (
              <PlayIcon className="size-4 translate-x-0.5" />
            )}
          </button>

          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="relative flex h-3 items-center">
              <div
                className={`h-1.5 w-full overflow-hidden rounded-full ${
                  isOwnMessage ? "bg-white/25" : "bg-[var(--bg-surface-hover)]"
                }`}
              >
                <div
                  className={`h-full rounded-full transition-all duration-100 ${
                    isOwnMessage ? "bg-white" : "bg-[var(--accent-primary)]"
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || 0}
                step={0.1}
                value={currentTime}
                onChange={handleSeek}
                aria-label="Seek voice message"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </div>

            <div
              className={`nexus-tabular flex justify-between text-[10.5px] ${
                isOwnMessage ? "text-white/80" : "text-[var(--text-secondary)]"
              }`}
            >
              <span>{formatAudioDuration(currentTime)}</span>
              <span>{formatAudioDuration(duration)}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
