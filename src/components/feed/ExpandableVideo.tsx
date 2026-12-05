"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Play, Pause } from "lucide-react";
import { useBodyScrollLock } from "@/lib/useBodyScrollLock";
import CandleLoader from "@/components/ui/CandleLoader";

interface ExpandableVideoProps {
  src: string;
  poster?: string;
  className?: string;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function ExpandableVideo({ src, poster, className }: ExpandableVideoProps) {
  const [open, setOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [objectFit, setObjectFit] = useState<"cover" | "contain">("contain");
  const [showControls, setShowControls] = useState(false);
  // True until the fullscreen video can actually play, and again while it
  // stalls to buffer — shows a spinner instead of a plain black screen.
  const [buffering, setBuffering] = useState(true);
  // Inline preview: spinner over a dark backdrop until the first frame is in
  // (otherwise it's an empty box in the chat bubble's colour).
  const [frameReady, setFrameReady] = useState(false);
  useEffect(() => {
    if (open) setBuffering(true);
  }, [open]);
  const draggingRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const expandedVideoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  function seekFromClientX(clientX: number) {
    const track = trackRef.current;
    const v = expandedVideoRef.current;
    if (!track || !v || !duration) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const time = ratio * duration;
    v.currentTime = time;
    setCurrentTime(time);
  }

  useEffect(() => {
    // Backup for the onPointer* handlers below: Pointer Events aren't
    // reliably cancelable in every WKWebView build Capacitor ships on, so a
    // manual non-passive touch listener (React's synthetic touch handlers
    // are passive by default and can't call preventDefault) gives a second,
    // more direct path to stop the native drag from reaching the scroll view.
    const track = trackRef.current;
    if (!open || !track) return;

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      draggingRef.current = true;
      seekFromClientX(e.touches[0].clientX);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!draggingRef.current) return;
      e.preventDefault();
      seekFromClientX(e.touches[0].clientX);
    };
    const onTouchEnd = () => { draggingRef.current = false; };

    track.addEventListener("touchstart", onTouchStart, { passive: false });
    track.addEventListener("touchmove", onTouchMove, { passive: false });
    track.addEventListener("touchend", onTouchEnd);
    track.addEventListener("touchcancel", onTouchEnd);
    return () => {
      track.removeEventListener("touchstart", onTouchStart);
      track.removeEventListener("touchmove", onTouchMove);
      track.removeEventListener("touchend", onTouchEnd);
      track.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [open, duration]);

  useEffect(() => {
    // iOS WebKit sometimes ignores the declarative autoplay attribute (e.g. after
    // the element is re-covered by an overlay) — force it via the play() API,
    // which is always permitted for muted video regardless of gesture state.
    videoRef.current?.play().catch(() => {});
  }, [src]);

  useEffect(() => {
    // Same as above, for the expanded (unmuted) lightbox video - this is
    // still tied to the user's tap that set `open`, so browsers allow it.
    if (open) {
      setIsPlaying(true);
      setShowControls(false);
      expandedVideoRef.current?.play().catch(() => {});
    }
  }, [open]);

  useBodyScrollLock(open);

  return (
    <>
      <div className="relative w-full cursor-zoom-in bg-black rounded-lg overflow-hidden min-h-[120px]">
        <video
          ref={videoRef}
          src={src}
          poster={poster}
          className={className ?? "w-full max-h-80 object-cover"}
          style={{ pointerEvents: "none" }}
          autoPlay
          muted
          loop
          playsInline
          // Metadata arrives before any frame is drawn, so hiding the loader
          // then left an empty box — wait for an actual picture.
          onLoadedData={() => setFrameReady(true)}
          onPlaying={() => setFrameReady(true)}
          onTimeUpdate={() => setFrameReady(true)}
          // Low Power Mode blocks autoplay and stops after metadata — give up
          // waiting after a grace period, so the loader can't stick. (Don't
          // count the poster as ready: iOS often doesn't draw it, which showed
          // an empty box in the bubble's colour until the video popped in.)
          onLoadedMetadata={() => {
            setTimeout(() => { if (videoRef.current?.paused) setFrameReady(true); }, 4000);
          }}
          onError={() => setFrameReady(true)}
        />
        {!frameReady && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 rounded-lg pointer-events-none">
            <CandleLoader size={32} label="Loading video" />
          </div>
        )}
        {/* Transparent tap-catcher: iOS WebKit toggles play/pause on a tapped
            <video> at a level below normal DOM z-stacking, so pointer-events:none
            above alone isn't reliably enough — this sibling is the actual tap target. */}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="absolute inset-0 w-full h-full"
          aria-label="Expand video"
        />
      </div>

      {open && createPortal(
        <div className="fixed inset-0 z-[100] bg-black touch-none">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute z-10 flex items-center justify-center w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
            style={{ top: "max(1rem, env(safe-area-inset-top))", right: "1rem" }}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          {buffering && (
            <div className="absolute inset-0 z-[5] flex items-center justify-center pointer-events-none text-white/80">
              <CandleLoader size={34} label="Loading video" />
            </div>
          )}
          <video
            ref={expandedVideoRef}
            src={src}
            poster={poster}
            autoPlay
            playsInline
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            onError={() => setBuffering(false)}
            className={`absolute inset-0 w-full h-full object-${objectFit}`}
            onClick={() => setShowControls((s) => !s)}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setDuration(v.duration);
              // Fill the screen edge-to-edge when the video's aspect ratio is
              // close to the viewport's (crop is barely noticeable); otherwise
              // letterbox so wide/tall videos aren't zoomed in and cropped.
              const videoAspect = v.videoWidth / v.videoHeight;
              const viewportAspect = window.innerWidth / window.innerHeight;
              const ratio = videoAspect / viewportAspect;
              setObjectFit(ratio > 0.75 && ratio < 1.33 ? "cover" : "contain");
            }}
          />

          {/* Bottom playback bar — hidden until the video is tapped */}
          <div
            className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-3 px-4 py-3 transition-opacity duration-200"
            style={{
              // Keep the scrubber well above the home-indicator strip: a
              // sideways drag along the bottom edge is iOS's "switch app"
              // gesture, which slid the whole app away mid-scrub.
              paddingBottom: "calc(env(safe-area-inset-bottom) + 2rem)",
              background: "linear-gradient(to top, rgba(0,0,0,0.85), rgba(0,0,0,0))",
              opacity: showControls ? 1 : 0,
              pointerEvents: showControls ? "auto" : "none",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                const v = expandedVideoRef.current;
                if (!v) return;
                if (v.paused) v.play().catch(() => {});
                else v.pause();
              }}
              className="flex items-center justify-center w-8 h-8 shrink-0 text-white"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            </button>
            <span className="text-xs text-white/80 tabular-nums shrink-0 w-9">{formatTime(currentTime)}</span>
            <div
              ref={trackRef}
              className="relative flex-1 h-8 flex items-center touch-none"
              role="slider"
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={duration || 0}
              aria-valuenow={currentTime}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                draggingRef.current = true;
                seekFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                e.preventDefault();
                seekFromClientX(e.clientX);
              }}
              onPointerUp={() => { draggingRef.current = false; }}
              onPointerCancel={() => { draggingRef.current = false; }}
            >
              <div className="w-full h-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-white"
                  style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
                />
              </div>
              <div
                className="absolute w-3 h-3 rounded-full bg-white -translate-x-1/2 shadow"
                style={{ left: `${duration ? (currentTime / duration) * 100 : 0}%` }}
              />
            </div>
            <span className="text-xs text-white/80 tabular-nums shrink-0 w-9">{formatTime(duration)}</span>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
