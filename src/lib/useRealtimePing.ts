"use client";
import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { rt, realtimeGeneration, resetRealtime, onRealtimeReset } from "@/lib/realtimeClient";

// Listen on a realtime topic the server pings (see realtimePing.ts) when a
// chat changes. Pings carry no message content: the handler re-fetches
// through our normal API. Returns whether the live connection is up, so the
// caller can keep only a slow backup poll while it is.
//
// The handler also gets a "resync" event when the connection comes back or
// the app returns to the foreground, since pings may have been missed then.

// Channels still closing, per client generation + topic.
const closing = new Map<string, Promise<unknown>>();

export function useRealtimePing(
  topic: string | null,
  onPing: (event: string, payload: Record<string, unknown>) => void,
) {
  const cb = useRef(onPing);
  cb.current = onPing;
  const [connected, setConnected] = useState(false);
  // Re-subscribe whenever the realtime client is replaced (see realtimeClient.ts).
  const [gen, setGen] = useState(realtimeGeneration());
  useEffect(() => onRealtimeReset(() => setGen(realtimeGeneration())), []);

  useEffect(() => {
    if (!topic) return;
    const client = rt();
    const key = `${gen}:${topic}`;
    let cancelled = false;
    let ch: RealtimeChannel | null = null;
    let first = true;
    let healTimer: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      // Re-entering the same chat right after leaving it: wait for the old
      // channel to finish closing, or supabase-js would hand it back to us.
      const prev = closing.get(key);
      if (prev) await prev;
      if (cancelled) return;
      ch = client
        .channel(topic)
        .on("broadcast", { event: "*" }, (m) => cb.current(m.event, (m.payload ?? {}) as Record<string, unknown>))
        .subscribe((status) => {
          if (cancelled) return;
          if (status === "SUBSCRIBED") {
            if (healTimer) { clearTimeout(healTimer); healTimer = null; }
            setConnected(true);
            if (!first) cb.current("resync", {});
            first = false;
            return;
          }
          setConnected(false);
          // Errored / timed out: replace the connection if it doesn't recover.
          if (!healTimer) healTimer = setTimeout(() => { healTimer = null; if (!cancelled) resetRealtime(); }, 3000);
        });
    })();
    if (gen > 0) cb.current("resync", {}); // new client: catch up on anything missed
    const onVisible = () => { if (!document.hidden) cb.current("resync", {}); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (healTimer) clearTimeout(healTimer);
      document.removeEventListener("visibilitychange", onVisible);
      setConnected(false);
      if (ch && gen === realtimeGeneration()) {
        const done = client.removeChannel(ch).catch(() => {}).finally(() => closing.delete(key));
        closing.set(key, done);
      }
    };
  }, [topic, gen]);

  return connected;
}
