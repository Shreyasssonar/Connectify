import { DownloadIcon, XIcon } from "lucide-react";
import { useEffect } from "react";

export function ImageLightbox({ src, alt = "Image preview", onClose }) {
  useEffect(() => {
    if (!src) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [src, onClose]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Image viewer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="absolute right-4 top-4 flex items-center gap-2">
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          download
          aria-label="Download image"
          className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          <DownloadIcon className="size-5" />
        </a>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          <XIcon className="size-5" />
        </button>
      </div>

      <img
        src={src}
        alt={alt}
        className="max-h-[88dvh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
      />
    </div>
  );
}
