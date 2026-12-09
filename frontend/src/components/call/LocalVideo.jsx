import { useEffect, useRef } from "react";

export function LocalVideo({ stream, isCameraOff = false, className = "" }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream || null;
    }
  }, [stream]);

  return (
    <div className={`relative overflow-hidden rounded-xl border border-white/20 bg-zinc-900 ${className}`}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`size-full object-cover ${isCameraOff ? "opacity-0" : "opacity-100"}`}
      />
      {isCameraOff ? (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-400">
          Camera off
        </div>
      ) : null}
    </div>
  );
}
