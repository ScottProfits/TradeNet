"use client";
import { useEffect, useRef } from "react";

// Like setInterval, but paused while the app/tab is hidden. When the page
// comes back it runs once right away and resumes the timer. In the iOS app,
// WKWebView can fire a backlog of plain intervals all at once when it's woken
// up after hours in the background — several components polling every 30s
// then pile up requests and re-renders, which made the app lag until it was
// restarted. Pausing also saves battery and data.
export function useVisibleInterval(
  fn: () => void,
  ms: number,
  { enabled = true, immediate = true }: { enabled?: boolean; immediate?: boolean } = {},
) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer === null) timer = setInterval(() => fnRef.current(), ms);
    };
    const stop = () => {
      if (timer !== null) { clearInterval(timer); timer = null; }
    };
    const onVisibility = () => {
      if (document.hidden) { stop(); return; }
      fnRef.current();
      start();
    };

    if (immediate) fnRef.current();
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ms, enabled, immediate]);
}
