"use client";
import { RealtimeClient } from "@supabase/supabase-js";

// Our own replaceable realtime (websocket) client for chat / DM pings.
//
// iOS kills the app's websocket while it's in the background without telling
// it. Trying to revive that socket doesn't work well: a dead socket can sit
// in "closing" for a long time, and supabase-js refuses to reconnect until it
// has closed, so channels stayed in channel_error and pings never arrived.
// Instead, when the app returns to the foreground, the network comes back, or
// a channel errors, we throw the client away and start a brand-new one; the
// listeners (inboxRealtime, useRealtimePing) resubscribe on it right away.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const MIN_HIDDEN_MS = 3000;
const MIN_RESET_GAP_MS = 2000;

let client: RealtimeClient | null = null;
let generation = 0;
let lastReset = 0;
let hiddenAt = 0;
let installed = false;
const resetListeners = new Set<() => void>();

function make() {
  return new RealtimeClient(`${URL.replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: ANON } });
}

/** The current realtime client (created on first use). */
export function rt(): RealtimeClient {
  install();
  if (!client) client = make();
  return client;
}

/** Bumps every time the client is replaced. */
export function realtimeGeneration() {
  return generation;
}

/** Replace the client with a fresh one; listeners resubscribe on it. */
export function resetRealtime() {
  const now = Date.now();
  if (now - lastReset < MIN_RESET_GAP_MS) return;
  lastReset = now;
  const old = client;
  client = make();
  generation++;
  // Don't wait for the old socket to close — it may never finish.
  if (old) void old.disconnect().catch(() => {});
  resetListeners.forEach((f) => f());
}

export function onRealtimeReset(fn: () => void) {
  resetListeners.add(fn);
  return () => { resetListeners.delete(fn); };
}

function install() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= MIN_HIDDEN_MS) resetRealtime();
  });
  window.addEventListener("online", () => resetRealtime());
}
