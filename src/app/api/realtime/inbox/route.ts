import { auth } from "@clerk/nextjs/server";
import { inboxTopic } from "@/lib/realtimePing";

// GET /api/realtime/inbox — the signed-in user's private realtime topic for
// DM pings. Only ever returned to that user.
export async function GET() {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  return Response.json({ topic: inboxTopic(userId) }, { headers: { "Cache-Control": "private, max-age=3600" } });
}
