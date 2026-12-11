"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { installRealtimeResume } from "@/lib/realtimeResume";

// Listen on a realtime topic the server pings (see realtimePing.ts) when a
// chat changes. Pings carry no message content: the handler re-fetches
// through our normal API. Returns whether the live connection is up, so the
// caller can keep only a slow backup poll while it is.
//
// The handler also gets a "resync" event when the connection comes back or
// the app returns to the foreground, since pings may have been missed then.
const closing = new Map<string, Promise<unknown>>();

export function useRealtimePing(
  topic: string | null,
  onPing: (event: string, payload: Record<string, unknown>) => void,
) {
  const cb = useRef(onPing);
  cb.current = onPing;
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!topic) return;
    installRealtimeResume();
    let cancelled = false;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    let first = true;
    void (async () => {
      // Re-entering the same chat right after leaving it: wait for the old
      // channel to finish closing, or supabase-js would hand it back to us.
      const prev = closing.get(topic);
      if (prev) await prev;
      if (cancelled) return;
      ch = supabase
        .channel(topic)
        .on("broadcast", { event: "*" }, (m) => cb.current(m.event, (m.payload ?? {}) as Record<string, unknown>))
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            setConnected(true);
            if (!first) cb.current("resync", {});
            first = false;
          } else {
            setConnected(false);
          }
        });
    })();
    const onVisible = () => { if (!document.hidden) cb.current("resync", {}); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      setConnected(false);
      if (ch) {
        const done = supabase.removeChannel(ch).catch(() => {}).finally(() => closing.delete(topic));
        closing.set(topic, done);
      }
    };
  }, [topic]);

  return connected;
}
