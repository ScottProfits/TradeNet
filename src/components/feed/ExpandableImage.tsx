"use client";
import { useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X } from "lucide-react";
import { clsx } from "clsx";
import LoadingFullImage from "@/components/feed/LoadingFullImage";
import CandleLoader from "@/components/ui/CandleLoader";

interface ExpandableImageProps {
  src: string;
  alt: string;
  /** Pass "h-full" when used inside a fixed-aspect grid cell (e.g. a multi-image gallery) so the thumbnail fills it instead of the default capped height. */
  thumbnailClassName?: string;
}

export default function ExpandableImage({ src, alt, thumbnailClassName }: ExpandableImageProps) {
  const [open, setOpen] = useState(false);
  const [thumbLoaded, setThumbLoaded] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={clsx(
          "relative block w-full cursor-zoom-in",
          thumbnailClassName ? "h-full" : undefined,
          // Hold space + show a spinner until the picture arrives, instead of
          // an empty gap (slow on a weak signal).
          !thumbLoaded && "bg-white/[0.04] rounded-lg",
          !thumbLoaded && !thumbnailClassName && "min-h-48"
        )}
      >
        {!thumbLoaded && (
          <span className="absolute inset-0 flex items-center justify-center text-white/50">
            <CandleLoader size={24} label="Loading image" />
          </span>
        )}
        <Image
          src={src}
          alt={alt}
          width={600}
          height={300}
          onLoad={() => setThumbLoaded(true)}
          onError={() => setThumbLoaded(true)}
          className={clsx(
            "w-full object-cover transition-opacity duration-200",
            thumbnailClassName ?? "max-h-80",
            thumbLoaded ? "opacity-100" : "opacity-0"
          )}
        />
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          style={{
            paddingTop: "max(1rem, env(safe-area-inset-top))",
            background: "radial-gradient(ellipse 90% 70% at 50% 42%, rgba(20,32,28,1) 0%, rgba(6,10,9,1) 60%, rgba(0,0,0,1) 100%)",
          }}
          onClick={() => setOpen(false)}
        >
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute flex items-center justify-center w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            style={{ top: "max(1rem, env(safe-area-inset-top))", right: "1rem" }}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <LoadingFullImage
            src={src}
            alt={alt}
            wrapperClassName="w-[92vw] h-[85vh]"
            className="w-full h-full object-contain rounded-lg shadow-2xl"
          />
        </div>,
        document.body
      )}
    </>
  );
}
