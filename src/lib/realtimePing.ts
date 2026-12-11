import { createHmac } from "crypto";

// Server side of realtime chat. The database stays locked to the server
// (RLS lockdown): instead of letting phones read tables over Realtime, the
// server sends a tiny Broadcast "ping" when something changes, and the phone
// then fetches through our normal authorised API. Topics are an HMAC of the
// channel / user id, handed out only to people allowed to see them, so a
// topic can't be guessed to eavesdrop on someone else's pings.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const SECRET = process.env.REALTIME_TOPIC_SECRET || SERVICE;

function hmac(s: string) {
  return createHmac("sha256", SECRET).update(s).digest("hex").slice(0, 32);
}

/** Topic for a room channel's chat. Only give it to members who can read it. */
export function channelTopic(channelId: string) {
  return `ch-${hmac(`channel:${channelId}`)}`;
}

/** A user's private inbox topic (DMs). Only give it to that user. */
export function inboxTopic(userId: string) {
  return `in-${hmac(`inbox:${userId}`)}`;
}

/** Send pings. Awaited (a serverless function may freeze right after it
 *  responds) but never throws: polling is still there as a backup. */
export async function ping(messages: { topic: string; event: string; payload?: Record<string, unknown> }[]) {
  try {
    await fetch(`${URL}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.map((m) => ({ ...m, payload: m.payload ?? {} })) }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* polling picks it up */
  }
}
