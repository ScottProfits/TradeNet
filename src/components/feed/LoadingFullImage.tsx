"use client";
import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { clsx } from "clsx";
import CandleLoader from "@/components/ui/CandleLoader";

// The feed thumbnail is next/image's 1200px copy, so it's usually already in
// the browser cache — show it instantly while the original (phone photos can
// be 3–5 MB) downloads, then swap the sharp one in.
function optimizedUrl(src: string) {
  if (!/^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\//.test(src)) return null;
  return `/_next/image?url=${encodeURIComponent(src)}&w=1200&q=75`;
}

const STALL_MS = 12_000;

// Full-size image for the fullscreen viewers: instant preview, spinner only
// when there's nothing to show yet, one automatic retry if the download
// stalls, and a message if it fails.
export default function LoadingFullImage({
  src,
  alt,
  className,
  wrapperClassName,
  draggable,
}: {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  draggable?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [previewOk, setPreviewOk] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const preview = optimizedUrl(src);
  const fullSrc = attempt ? `${src}${src.includes("?") ? "&" : "?"}r=${attempt}` : src;

  useEffect(() => {
    setState("loading");
    setAttempt(0);
    setPreviewOk(false);
  }, [src]);

  // Don't rely on the load event alone (it can be missed for cached images on
  // iOS) — also poll the element, and retry once if the download stalls.
  useEffect(() => {
    if (state !== "loading") return;
    const poll = setInterval(() => {
      const el = ref.current;
      if (el?.complete && el.naturalWidth > 0) setState("loaded");
    }, 300);
    const stall = setTimeout(() => {
      if (attempt === 0) setAttempt(1);
    }, STALL_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(stall);
    };
  }, [state, attempt]);

  const showPreview = state !== "loaded" && !!preview;

  return (
    <div className={clsx("relative flex items-center justify-center", wrapperClassName)} onClick={(e) => e.stopPropagation()}>
      {showPreview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={preview}
          alt=""
          aria-hidden
          draggable={false}
          onLoad={() => setPreviewOk(true)}
          className={clsx("absolute inset-0 w-full h-full object-contain", previewOk ? "opacity-100" : "opacity-0")}
        />
      )}
      {state !== "loaded" && !previewOk && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none text-white/70">
          {state === "loading" ? (
            <CandleLoader size={32} label="Loading image" />
          ) : (
            <>
              <ImageOff className="w-7 h-7" />
              <span className="text-sm">Couldn&apos;t load this image</span>
            </>
          )}
        </div>
      )}
      {/* While upgrading from the preview, a small spinner in the corner. */}
      {previewOk && state === "loading" && (
        <CandleLoader size={16} label="Loading full image" className="absolute bottom-3 right-3" />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={fullSrc}
        ref={ref}
        src={fullSrc}
        alt={alt}
        draggable={draggable}
        onLoad={() => setState("loaded")}
        onError={() => (attempt === 0 ? setAttempt(1) : setState("error"))}
        className={clsx(className, "relative transition-opacity duration-200", state === "loaded" ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}
