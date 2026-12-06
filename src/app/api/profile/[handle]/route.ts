import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const { userId } = await auth();
  // Cursor pagination for "load more" on the trade/post history — separate
  // cursors per type (trades and posts can have very different age
  // distributions, so one shared cursor can silently skip items that fall
  // between the two tables' real boundaries). When either is present, skip
  // the profile/followers/following work below and return just the next
  // page (see loadMoreHistory in the profile page).
  const url = new URL(req.url);
  const beforeTrades = url.searchParams.get("beforeTrades");
  const beforePosts = url.searchParams.get("beforePosts");
  const isPaginating = beforeTrades !== null || beforePosts !== null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("handle", handle)
    .single();

  if (error || !profile) return new Response("Not found", { status: 404 });
  // ?lite=1 — just the profile (e.g. a DM header needs only name + photo).
  if (url.searchParams.get("lite")) {
    const { id, handle: h, full_name, avatar_url, verified } = profile;
    return Response.json({ profile: { id, handle: h, full_name, avatar_url, verified } });
  }

  const isOwner = userId === profile.id;
  let tradesQuery = supabase
    .from("trades")
    .select("*")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (!isOwner) tradesQuery = tradesQuery.eq("is_public", true);
  if (beforeTrades) tradesQuery = tradesQuery.lt("created_at", beforeTrades);

  let postsQuery = supabase
    .from("posts")
    .select("*")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: false })
    .limit(20);
  if (beforePosts) postsQuery = postsQuery.lt("created_at", beforePosts);

  // Everything below only depends on the profile, so fetch it all at once
  // instead of one query after another.
  const [
    { data: tradesRaw },
    { data: postsRaw },
    followersRes,
    followingRes,
    followRowRes,
    channelsRes,
  ] = await Promise.all([
    tradesQuery,
    postsQuery,
    isPaginating
      ? Promise.resolve({ count: 0 })
      : supabase.from("follows").select("*", { count: "exact", head: true }).eq("following_id", profile.id),
    isPaginating
      ? Promise.resolve({ count: 0 })
      : supabase.from("follows").select("*", { count: "exact", head: true }).eq("follower_id", profile.id),
    !isPaginating && userId && userId !== profile.id
      ? supabase.from("follows").select("follower_id").eq("follower_id", userId).eq("following_id", profile.id).maybeSingle()
      : Promise.resolve({ data: null }),
    // Channels this user owns and has chosen to surface on their profile.
    // rooms has RLS with no policies, so this must use the admin client.
    isPaginating
      ? Promise.resolve({ data: [] })
      : supabaseAdmin
          .from("rooms")
          .select("id, name, slug, avatar_url, price_cents, member_count")
          .eq("owner_id", profile.id)
          .eq("show_on_profile", true)
          .order("created_at", { ascending: true }),
  ]);

  let trades: Array<Record<string, unknown>> = tradesRaw ?? [];
  let posts: Array<Record<string, unknown>> = postsRaw ?? [];
  const tradeIds = trades.map((t) => t.id as string);
  const postIds = posts.map((p) => p.id as string);
  const [{ data: myTradeLikes }, { data: myLikes }] = await Promise.all([
    userId && tradeIds.length
      ? supabase.from("likes").select("trade_id").eq("user_id", userId).in("trade_id", tradeIds)
      : Promise.resolve({ data: [] as { trade_id: string }[] }),
    userId && postIds.length
      ? supabase.from("post_likes").select("post_id").eq("user_id", userId).in("post_id", postIds)
      : Promise.resolve({ data: [] as { post_id: string }[] }),
  ]);
  const tradeLikedSet = new Set((myTradeLikes ?? []).map((l: { trade_id: string }) => l.trade_id));
  trades = trades.map((t) => ({ ...t, liked_by_me: tradeLikedSet.has(t.id as string) }));
  const likedSet = new Set((myLikes ?? []).map((l: { post_id: string }) => l.post_id));
  posts = posts.map((p) => ({
    ...p,
    profiles: { id: profile.id, handle: profile.handle, avatar_url: profile.avatar_url, verified: profile.verified },
    liked_by_me: likedSet.has(p.id as string),
  }));

  if (isPaginating) return Response.json({ trades, posts });

  const followersCount = followersRes.count;
  const followingCount = followingRes.count;
  const isFollowing = !!followRowRes.data;
  const channelsRaw = channelsRes.data;

  return Response.json({
    profile,
    trades: trades ?? [],
    posts,
    followersCount: followersCount ?? 0,
    followingCount: followingCount ?? 0,
    isFollowing,
    isOwner,
    channels: channelsRaw ?? [],
  });
}
