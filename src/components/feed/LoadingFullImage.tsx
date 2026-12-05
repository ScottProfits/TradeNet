"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, ImageOff } from "lucide-react";
import { clsx } from "clsx";

// Full-size image for the fullscreen viewers. The original file can take a
// moment to arrive, so show a spinner in its place instead of a blank screen,
// and a message if it fails.
export default function LoadingFullImage({
  src,
  alt,
  className,
  draggable,
}: {
  src: string;
  alt: string;
  className?: string;
  draggable?: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  // A cached image can finish before React attaches onLoad.
  useEffect(() => {
    setState(ref.current?.complete && ref.current.naturalWidth > 0 ? "loaded" : "loading");
  }, [src]);

  return (
    <>
      {state !== "loaded" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 pointer-events-none text-white/70">
          {state === "loading" ? (
            <Loader2 className="w-8 h-8 animate-spin" aria-label="Loading image" />
          ) : (
            <>
              <ImageOff className="w-7 h-7" />
              <span className="text-sm">Couldn&apos;t load this image</span>
            </>
          )}
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={src}
        alt={alt}
        draggable={draggable}
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
        onClick={(e) => e.stopPropagation()}
        className={clsx(className, "transition-opacity duration-200", state === "loaded" ? "opacity-100" : "opacity-0")}
      />
    </>
  );
}
