"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { installRealtimeResume } from "@/lib/realtimeResume";

// One shared realtime connection to the signed-in user's private inbox topic
// (DM pings from the server, see realtimePing.ts). The red-dot badges and an
// open DM thread both listen here. supabase-js returns the same channel for
// the same topic, so separate subscriptions would tear each other down.

type Listener = (event: string, payload: Record<string, unknown>) => void;

const listeners = new Set<Listener>();
const connListeners = new Set<(c: boolean) => void>();
let channel: ReturnType<typeof supabase.channel> | null = null;
let starting = false;
let connected = false;

function emit(event: string, payload: Record<string, unknown>) {
  listeners.forEach((l) => l(event, payload));
}
function setConnected(c: boolean) {
  connected = c;
  connListeners.forEach((l) => l(c));
}
function onVisible() {
  if (!document.hidden) emit("resync", {});
}

async function start() {
  if (channel || starting) return;
  installRealtimeResume();
  starting = true;
  try {
    const r = await fetch("/api/realtime/inbox");
    if (!r.ok) return;
    const { topic } = await r.json();
    if (!topic || !listeners.size || channel) return;
    let first = true;
    channel = supabase
      .channel(topic)
      .on("broadcast", { event: "*" }, (m) => emit(m.event, (m.payload ?? {}) as Record<string, unknown>))
      .subscribe((status) => {
        const up = status === "SUBSCRIBED";
        setConnected(up);
        if (up && !first) emit("resync", {}); // reconnected: pings may have been missed
        if (up) first = false;
      });
    document.addEventListener("visibilitychange", onVisible);
  } catch {
    /* polling is the backup */
  } finally {
    starting = false;
  }
}

function stop() {
  if (!channel) return;
  document.removeEventListener("visibilitychange", onVisible);
  void supabase.removeChannel(channel);
  channel = null;
  setConnected(false);
}

/** Listen for inbox pings ("dm", and "resync" after a reconnect or return to
 *  the foreground). Returns whether the live connection is up. */
export function useInboxRealtime(enabled: boolean, onPing: Listener): boolean {
  const cb = useRef(onPing);
  cb.current = onPing;
  const [isConnected, setIsConnected] = useState(connected);

  useEffect(() => {
    if (!enabled) return;
    const l: Listener = (e, p) => cb.current(e, p);
    listeners.add(l);
    connListeners.add(setIsConnected);
    setIsConnected(connected);
    void start();
    return () => {
      listeners.delete(l);
      connListeners.delete(setIsConnected);
      if (!listeners.size) stop();
    };
  }, [enabled]);

  return enabled && isConnected;
}
