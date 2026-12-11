"use client";
import { supabase } from "@/lib/supabase";

// iOS kills the app's websocket while it's in the background without telling
// it. When the app comes back, supabase-js only notices on its next heartbeat
// (every 25s), so pings sent meanwhile — a new DM, a chat message — waited up
// to ~30s. On returning to the foreground (or getting the network back) we
// force a fresh connection instead; channels rejoin in well under a second
// and our hooks then resync from the API.

const MIN_HIDDEN_MS = 3000;
let installed = false;
let hiddenAt = 0;

async function reconnect() {
  if (!supabase.getChannels().length) return;
  const rt = supabase.realtime;
  // A dead socket may never finish closing; don't wait on it for long.
  await Promise.race([rt.disconnect(), new Promise((r) => setTimeout(r, 1000))]);
  rt.connect();
}

export function installRealtimeResume() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= MIN_HIDDEN_MS) void reconnect();
  });
  window.addEventListener("online", () => void reconnect());
}
