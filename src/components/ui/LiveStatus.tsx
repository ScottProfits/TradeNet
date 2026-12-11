"use client";
import { useInboxDebug } from "@/lib/inboxRealtime";

function ago(t: number | null) {
  if (!t) return "never";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`;
}

// Small diagnostic line: is the live (realtime) connection up, and when did
// the last ping arrive? Used to check instant DMs / red dots on a device.
export default function LiveStatus() {
  const d = useInboxDebug();
  const ok = d.status === "connected";
  return (
    <p className="text-center text-[11px] text-gray-600 pb-4">
      <span className={ok ? "text-green-500" : "text-amber-500"}>●</span> Live connection: {d.status} ({ago(d.since)})
      {" · "}last ping: {d.lastEvent ? `${d.lastEvent} ${ago(d.lastPingAt)}` : "none yet"}{d.resets ? ` · reconnects: ${d.resets}` : ""}
    </p>
  );
}
