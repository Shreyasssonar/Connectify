import { useEffect, useRef } from "react";

export function RemoteVideo({ stream, peerName = "Participant", className = "" }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream || null;
    }
  }, [stream]);

  return (
    <div className={`relative overflow-hidden bg-zinc-950 ${className}`}>
      <video ref={videoRef} autoPlay playsInline className="size-full object-cover" />
      {!stream ? (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-400">
          Waiting for {peerName}&apos;s video...
        </div>
      ) : null}
    </div>
  );
}
