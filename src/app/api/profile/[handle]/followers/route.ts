import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";

type FollowUser = { id: string; handle: string; avatar_url: string; verified: boolean };

// GET /api/profile/:handle/followers — both lists, plus which of those people
// the viewer already follows (so the list needs only one request).
export async function GET(_req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;

  const [{ data: profile }, { userId }] = await Promise.all([
    supabase.from("profiles").select("id").eq("handle", handle).single(),
    auth(),
  ]);
  if (!profile) return new Response("Not found", { status: 404 });

  const [{ data: followersRaw }, { data: followingRaw }] = await Promise.all([
    supabase
      .from("follows")
      .select("profiles!follows_follower_id_fkey (id, handle, avatar_url, verified)")
      .eq("following_id", profile.id),
    supabase
      .from("follows")
      .select("profiles!follows_following_id_fkey (id, handle, avatar_url, verified)")
      .eq("follower_id", profile.id),
  ]);
  const followers = (followersRaw?.map((f) => f.profiles) ?? []) as unknown as FollowUser[];
  const following = (followingRaw?.map((f) => f.profiles) ?? []) as unknown as FollowUser[];

  const status: Record<string, boolean> = {};
  const ids = [...new Set([...followers, ...following].filter(Boolean).map((u) => u.id))];
  if (userId && ids.length) {
    const { data } = await supabase
      .from("follows")
      .select("following_id")
      .eq("follower_id", userId)
      .in("following_id", ids);
    for (const id of ids) status[id] = false;
    for (const row of data ?? []) status[row.following_id] = true;
  }

  return Response.json({ followers, following, status });
}
