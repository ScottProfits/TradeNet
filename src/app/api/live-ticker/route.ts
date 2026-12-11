import { supabase } from "@/lib/supabase";

// Same for every visitor: let Vercel's CDN answer repeat requests so the
// function only runs about once per 30s instead of once per open app.
const CACHE = { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" };

export async function GET() {
  const { data } = await supabase
    .from("trades")
    .select("id, ticker, direction, pnl, created_at, profiles!trades_user_id_fkey(handle, verified)")
    .order("created_at", { ascending: false })
    .limit(30);

  return Response.json(data ?? [], { headers: CACHE });
}
