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
let stopping: Promise<unknown> | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;

// What the connection is doing, for the status line in Settings.
export type InboxDebug = { status: string; lastEvent: string | null; lastPingAt: number | null; since: number };
let debug: InboxDebug = { status: "not started", lastEvent: null, lastPingAt: null, since: Date.now() };
const debugListeners = new Set<(d: InboxDebug) => void>();
function setDebug(patch: Partial<InboxDebug>) {
  debug = { ...debug, ...patch };
  debugListeners.forEach((l) => l(debug));
}

function emit(event: string, payload: Record<string, unknown>) {
  if (event !== "resync") setDebug({ lastEvent: event, lastPingAt: Date.now() });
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
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
  if (channel || starting) return;
  installRealtimeResume();
  starting = true;
  try {
    // supabase-js hands back the existing channel for a topic until it has
    // fully closed, so a quick stop → start would "reuse" a dying channel.
    if (stopping) await stopping;
    setDebug({ status: "connecting", since: Date.now() });
    const r = await fetch("/api/realtime/inbox", { cache: "no-store" });
    if (!r.ok) { setDebug({ status: `no topic (HTTP ${r.status})`, since: Date.now() }); return; }
    const { topic } = await r.json();
    if (!topic || !listeners.size || channel) return;
    let first = true;
    channel = supabase
      .channel(topic)
      .on("broadcast", { event: "*" }, (m) => emit(m.event, (m.payload ?? {}) as Record<string, unknown>))
      .subscribe((status) => {
        setDebug({ status: status === "SUBSCRIBED" ? "connected" : status.toLowerCase(), since: Date.now() });
        const up = status === "SUBSCRIBED";
        setConnected(up);
        if (up && !first) emit("resync", {}); // reconnected: pings may have been missed
        if (up) first = false;
      });
    document.addEventListener("visibilitychange", onVisible);
  } catch (e) {
    setDebug({ status: `error: ${e instanceof Error ? e.message : "unknown"}`, since: Date.now() });
  } finally {
    starting = false;
  }
}

function stop() {
  if (!channel) return;
  document.removeEventListener("visibilitychange", onVisible);
  const ch = channel;
  channel = null;
  stopping = supabase.removeChannel(ch).catch(() => {}).finally(() => { stopping = null; });
  setConnected(false);
  setDebug({ status: "stopped", since: Date.now() });
}

/** Connection state for the status line in Settings. */
export function useInboxDebug(): InboxDebug {
  const [d, setD] = useState(debug);
  useEffect(() => {
    debugListeners.add(setD);
    setD(debug);
    const t = setInterval(() => setD({ ...debug }), 1000); // keep "Xs ago" ticking
    return () => { debugListeners.delete(setD); clearInterval(t); };
  }, []);
  return d;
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
      // Brief gaps (e.g. pages without the top menu) shouldn't drop the
      // connection; only close it if nothing re-subscribes for a while.
      if (!listeners.size) {
        if (stopTimer) clearTimeout(stopTimer);
        stopTimer = setTimeout(() => { stopTimer = null; if (!listeners.size) stop(); }, 30000);
      }
    };
  }, [enabled]);

  return enabled && isConnected;
}
