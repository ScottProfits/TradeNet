import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { userId } = await auth();
  const [{ data: trade }, { data: myLike }] = await Promise.all([
    supabase
      .from("trades")
      .select(`*, profiles!trades_user_id_fkey(id, handle, full_name, avatar_url, verified, brokerage)`)
      .eq("id", id)
      .single(),
    userId
      ? supabaseAdmin.from("likes").select("trade_id").eq("user_id", userId).eq("trade_id", id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (!trade) return new Response("Not found", { status: 404 });
  return Response.json({ ...trade, liked_by_me: !!myLike });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;

  const { data: trade } = await supabase
    .from("trades")
    .select("user_id")
    .eq("id", id)
    .single();

  if (!trade) return new Response("Not found", { status: 404 });
  if (trade.user_id !== userId) return new Response("Forbidden", { status: 403 });

  await supabaseAdmin.from("trades").delete().eq("id", id);
  return new Response("OK", { status: 200 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const { ticker, direction, entry, exit, shares, caption, strategy, image_url, pnl_sign } = await req.json();

  const { data: trade } = await supabase.from("trades").select("user_id").eq("id", id).single();
  if (!trade) return new Response("Not found", { status: 404 });
  if (trade.user_id !== userId) return new Response("Forbidden", { status: 403 });

  const entryNum = parseFloat(entry);
  const exitNum = parseFloat(exit);
  const sharesNum = parseFloat(shares) || 1;
  let pnl = 0;
  let pnl_percent = 0;
  if (!isNaN(entryNum) && !isNaN(exitNum)) {
    pnl = direction === "LONG"
      ? (exitNum - entryNum) * sharesNum
      : (entryNum - exitNum) * sharesNum;
    if (entryNum !== 0) {
      pnl_percent = direction === "LONG"
        ? ((exitNum - entryNum) / entryNum) * 100
        : ((entryNum - exitNum) / entryNum) * 100;
    }
  }

  // A short can still be a profit — let the poster explicitly say which,
  // rather than forcing the sign implied by entry/exit direction math.
  if (pnl_sign === "profit" || pnl_sign === "loss") {
    const sign = pnl_sign === "loss" ? -1 : 1;
    pnl = Math.abs(pnl) * sign;
    pnl_percent = Math.abs(pnl_percent) * sign;
  }

  const updateFields: Record<string, unknown> = { ticker, direction, entry: entryNum, exit: exitNum, pnl, pnl_percent, caption, strategy };
  if (image_url !== undefined) updateFields.image_url = image_url;

  const { data: updated, error } = await supabaseAdmin
    .from("trades")
    .update(updateFields)
    .eq("id", id)
    .select()
    .single();

  if (error) return new Response(error.message, { status: 500 });
  return Response.json(updated);
}
