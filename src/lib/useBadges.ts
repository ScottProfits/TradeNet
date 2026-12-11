"use client";
import { useEffect, useState } from "react";
import { useVisibleInterval } from "@/lib/useVisibleInterval";
import { useInboxRealtime } from "@/lib/inboxRealtime";

// One shared poll for the unread-DM count and the notifications list.
// The desktop Navbar, NotificationBell, MobileTopMenu and MobileNav are all
// mounted at once (the desktop ones are only hidden with CSS), and each used
// to poll both endpoints on its own: 6 requests every 30s per open app.
// Now they share one result and one request pair.

type Badges = { unreadDms: number; notifs: { read: boolean }[] };

const POLL_MS = 45000;
let state: Badges = { unreadDms: 0, notifs: [] };
const subs = new Set<(s: Badges) => void>();
let inflight: Promise<void> | null = null;
let lastAt = 0;

function emit(next: Badges) {
  state = next;
  subs.forEach((f) => f(state));
}

/** Fetch both now. Calls within a few seconds of the last fetch are skipped,
 *  so every subscriber's timer firing together costs one request pair. */
export function refreshBadges(force = false): Promise<void> {
  // A forced refresh (something was just marked read) must not reuse a
  // request that started before the change: run again once it finishes.
  if (inflight) return force ? inflight.then(() => refreshBadges(true)) : inflight;
  if (!force && Date.now() - lastAt < 10000) return Promise.resolve();
  inflight = Promise.all([
    fetch("/api/messages?unread=1").then((r) => (r.ok ? r.json() : { count: 0 })),
    fetch("/api/notifications").then((r) => (r.ok ? r.json() : [])),
  ])
    .then(([dms, notifs]) => {
      lastAt = Date.now();
      emit({ unreadDms: dms?.count ?? 0, notifs: Array.isArray(notifs) ? notifs : [] });
    })
    .catch(() => {})
    .finally(() => { inflight = null; });
  return inflight;
}

/** Update the shared list locally (e.g. mark all read when the bell opens). */
export function updateBadgeNotifs<N extends { read: boolean }>(fn: (n: N[]) => N[]) {
  emit({ ...state, notifs: fn(state.notifs as N[]) });
}

export function useBadges<N extends { read: boolean } = { read: boolean }>(enabled: boolean) {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    return () => { subs.delete(setS); };
  }, []);
  useVisibleInterval(() => void refreshBadges(), POLL_MS, { enabled });
  // A new DM pings the inbox right away, so the red dot doesn't wait for the poll.
  useInboxRealtime(enabled, (event, payload) => {
    if (event !== "dm" && event !== "resync") return;
    // A new incoming DM: show the dot now, then load the real count.
    if (event === "dm" && payload.incoming && !location.pathname.startsWith("/messages/")) {
      emit({ ...state, unreadDms: Math.max(state.unreadDms, 1) });
    }
    void refreshBadges(true);
  });
  const unreadNotifs = s.notifs.filter((n) => !n.read).length;
  return { unreadDms: s.unreadDms, notifs: s.notifs as N[], unreadNotifs };
}

/** Mark every notification read in the shared badge state right away, then
 *  re-check once the server has saved it (pass the PATCH request). */
export function markNotifsRead(saved?: Promise<unknown>) {
  emit({ ...state, notifs: state.notifs.map((n) => ({ ...n, read: true })) });
  if (saved) void saved.then(() => refreshBadges(true)).catch(() => {});
}

/** Clear the DM badge locally (e.g. when the Messages link is tapped). */
export function clearUnreadDms() {
  emit({ ...state, unreadDms: 0 });
}
