"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { ArrowDown } from "lucide-react";
import CandleLoader from "@/components/ui/CandleLoader";

const PULL_THRESHOLD = 95;
const MAX_PULL = 140;
const DRAG_RESISTANCE = 0.35;
const DEAD_ZONE = 12;

export default function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: React.ReactNode }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const startY = useRef<number | null>(null);
  const pulling = useRef(false);
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  // Mirrors of state for the touch handlers, so they're attached once instead
  // of being torn down and re-added on every frame of a pull.
  const distanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const setDist = useCallback((d: number) => {
    distanceRef.current = d;
    setDistance(d);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    // The touchmove listener has to be non-passive to stop the page's own
    // bounce while pulling — but a non-passive listener makes iOS wait on
    // JavaScript before every scroll, so scrolling stalls whenever the page
    // is busy. Attach it only while a pull could actually be happening.
    let moveAttached = false;
    const detachMove = () => {
      if (moveAttached) el.removeEventListener("touchmove", onTouchMove);
      moveAttached = false;
    };

    const reset = () => {
      startY.current = null;
      pulling.current = false;
      detachMove();
      setDist(0);
    };

    function onTouchStart(e: TouchEvent) {
      if (window.scrollY > 0 || refreshingRef.current) return;
      startY.current = e.touches[0].clientY;
      pulling.current = true;
      if (!moveAttached) {
        el!.addEventListener("touchmove", onTouchMove, { passive: false });
        moveAttached = true;
      }
    }

    function onTouchMove(e: TouchEvent) {
      if (!pulling.current || startY.current === null || refreshingRef.current) return;
      const moved = e.touches[0].clientY - startY.current;
      // Finger going up = scrolling down the feed: hand it back to the browser.
      if (moved < -DEAD_ZONE || window.scrollY > 0) { reset(); return; }
      const rawDelta = moved - DEAD_ZONE;
      if (rawDelta <= 0) { if (distanceRef.current) setDist(0); return; }
      e.preventDefault();
      setDist(Math.min(rawDelta * DRAG_RESISTANCE, MAX_PULL));
    }

    async function onTouchEnd() {
      if (!pulling.current) return;
      detachMove();
      if (distanceRef.current >= PULL_THRESHOLD && !refreshingRef.current) {
        refreshingRef.current = true;
        setRefreshing(true);
        setDist(PULL_THRESHOLD);
        try {
          await onRefreshRef.current();
        } finally {
          refreshingRef.current = false;
          setRefreshing(false);
          reset();
        }
      } else {
        reset();
      }
    }

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchend", onTouchEnd);
    el.addEventListener("touchcancel", reset);

    return () => {
      detachMove();
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", reset);
    };
  }, [setDist]);

  const progress = Math.min(distance / PULL_THRESHOLD, 1);
  const indicatorHeight = refreshing ? PULL_THRESHOLD : distance;

  return (
    <div ref={containerRef}>
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          height: indicatorHeight,
          opacity: progress,
          transition: pulling.current ? "none" : "height 0.2s ease, opacity 0.2s ease",
        }}
      >
        {refreshing ? (
          <CandleLoader size={20} label="Refreshing" />
        ) : (
          <ArrowDown
            className="w-5 h-5 text-[var(--green)] transition-transform duration-150"
            style={{ transform: `rotate(${progress * 180}deg)` }}
          />
        )}
      </div>
      {children}
    </div>
  );
}
