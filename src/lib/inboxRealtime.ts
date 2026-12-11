"use client";
import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { rt, realtimeGeneration, resetRealtime, onRealtimeReset } from "@/lib/realtimeClient";

// One shared realtime connection to the signed-in user's private inbox topic
// (DM pings from the server, see realtimePing.ts). The red-dot badges and an
// open DM thread both listen here. supabase-js returns the same channel for
// the same topic, so separate subscriptions would tear each other down.

type Listener = (event: string, payload: Record<string, unknown>) => void;

const listeners = new Set<Listener>();
const connListeners = new Set<(c: boolean) => void>();
let topic: string | null = null;
let channel: RealtimeChannel | null = null;
let channelGen = -1;
let starting = false;
let connected = false;
let stopping: Promise<unknown> | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let healTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeReset: (() => void) | null = null;

// What the connection is doing, for the status line in Settings.
export type InboxDebug = { status: string; lastEvent: string | null; lastPingAt: number | null; since: number; resets: number };
let debug: InboxDebug = { status: "not started", lastEvent: null, lastPingAt: null, since: Date.now(), resets: 0 };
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

function subscribe() {
  if (!topic) return;
  const gen = realtimeGeneration();
  const client = rt();
  let first = true;
  channelGen = gen;
  channel = client
    .channel(topic)
    .on("broadcast", { event: "*" }, (m) => emit(m.event, (m.payload ?? {}) as Record<string, unknown>))
    .subscribe((status, err) => {
      if (gen !== realtimeGeneration()) return; // an old, replaced client
      const up = status === "SUBSCRIBED";
      const detail = !up && err ? `: ${String(err.message ?? err).slice(0, 120)}` : "";
      setDebug({ status: up ? "connected" : status.toLowerCase() + detail, since: Date.now() });
      setConnected(up);
      if (up) {
        if (healTimer) { clearTimeout(healTimer); healTimer = null; }
        if (!first) emit("resync", {});
        first = false;
        return;
      }
      // Errored / timed out: give it a moment to recover on its own, then
      // replace the whole connection.
      if (!healTimer) {
        healTimer = setTimeout(() => {
          healTimer = null;
          if (!connected && listeners.size) resetRealtime();
        }, 3000);
      }
    });
}

async function start() {
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
  if ((channel && channelGen === realtimeGeneration()) || starting) return;
  if (!unsubscribeReset) {
    // New client after a reset: drop the old channel and subscribe again.
    unsubscribeReset = onRealtimeReset(() => {
      setDebug({ resets: debug.resets + 1 });
      if (!listeners.size || !topic) return;
      channel = null;
      setConnected(false);
      setDebug({ status: "reconnecting", since: Date.now() });
      subscribe();
      emit("resync", {});
    });
  }
  starting = true;
  try {
    // supabase-js hands back the existing channel for a topic until it has
    // fully closed, so a quick stop → start would "reuse" a dying channel.
    if (stopping) await stopping;
    if (!topic) {
      setDebug({ status: "connecting", since: Date.now() });
      const r = await fetch("/api/realtime/inbox", { cache: "no-store" });
      if (!r.ok) { setDebug({ status: `no topic (HTTP ${r.status})`, since: Date.now() }); return; }
      topic = (await r.json()).topic ?? null;
    }
    if (!topic || !listeners.size || (channel && channelGen === realtimeGeneration())) return;
    subscribe();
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
  topic = null; // re-fetch next time (the signed-in account may change)
  if (channelGen === realtimeGeneration()) {
    stopping = rt().removeChannel(ch).catch(() => {}).finally(() => { stopping = null; });
  }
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
