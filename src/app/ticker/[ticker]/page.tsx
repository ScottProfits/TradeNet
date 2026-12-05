"use client";
import { useParams } from "next/navigation";
import { useCachedFetch } from "@/lib/useCachedFetch";
import TradeCard from "@/components/feed/TradeCard";
import { Trade, Trader } from "@/types";
import { TrendingUp, TrendingDown, Newspaper, ExternalLink } from "lucide-react";
import CandleLoader from "@/components/ui/CandleLoader";
import BackButton from "@/components/ui/BackButton";
import { timeAgo } from "@/lib/timeAgo";

interface RealTrade {
  id: string;
  user_id: string;
  ticker: string;
  direction: "LONG" | "SHORT";
  entry: number;
  exit: number;
  pnl: number;
  pnl_percent: number;
  caption: string;
  likes_count: number;
  comments_count: number;
  image_url: string | null;
  strategy: string | null;
  liked_by_me: boolean;
  created_at: string;
  source?: string | null;
  profiles: { id: string; handle: string; avatar_url: string; brokerage: string; verified: boolean };
}

interface TickerNews {
  symbol: string;
  quote: { price: number; change: number | null; name: string | null } | null;
  news: { title: string; source: string; url: string; published: string }[];
}

export default function TickerPage() {
  const params = useParams<{ ticker: string }>();
  let ticker = params.ticker;
  try { ticker = decodeURIComponent(ticker); } catch { /* already decoded */ }
  const { data: newsData, loading: newsLoading } = useCachedFetch<TickerNews>(
    `ticker-news:${ticker}`,
    `/api/ticker-news?symbol=${encodeURIComponent(ticker)}`
  );
  const q = newsData?.quote ?? null;
  const up = (q?.change ?? 0) >= 0;
  const { data, loading: fetchLoading } = useCachedFetch<{ results: RealTrade[] }>(
    `ticker:${ticker}`,
    `/api/search?q=${encodeURIComponent(ticker)}`
  );
  const trades = data?.results ?? [];
  const loading = fetchLoading && trades.length === 0;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <BackButton className="flex items-center gap-1 text-xs text-gray-500 hover:text-white transition-colors -mb-3" />
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center ${up ? "bg-[var(--green)]/20" : "bg-[var(--red)]/20"}`}>
          {up ? <TrendingUp className="w-5 h-5 text-[var(--green)]" /> : <TrendingDown className="w-5 h-5 text-[var(--red)]" />}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-white">${ticker.toUpperCase()}</h1>
          <p className="text-gray-500 text-sm truncate">
            {q?.name ? `${q.name} · ` : ""}
            {loading ? "Loading..." : `${trades.length} trade${trades.length !== 1 ? "s" : ""} posted`}
          </p>
        </div>
        {q && (
          <div className="text-right shrink-0">
            <p className="text-white font-semibold">
              {q.price.toLocaleString(undefined, { maximumFractionDigits: q.price < 10 ? 4 : 2 })}
            </p>
            {q.change !== null && (
              <p className={`text-sm font-semibold ${up ? "text-[var(--green)] glow-green" : "text-[var(--red)] glow-red"}`}>
                {up ? "+" : ""}{q.change.toFixed(2)}% today
              </p>
            )}
          </div>
        )}
      </div>

      {/* Why it's moving — latest headlines for this ticker */}
      <section className="feed-card rounded-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 pt-4 pb-2">
          <Newspaper className="w-4 h-4 text-[var(--green)]" />
          <h2 className="text-sm font-semibold text-white">Why it&apos;s moving</h2>
        </div>
        {newsLoading && !newsData ? (
          <div className="flex justify-center py-6"><CandleLoader size={22} label="Loading news" /></div>
        ) : newsData?.news.length ? (
          <ul className="divide-y divide-white/[0.06]">
            {newsData.news.slice(0, 6).map((n) => (
              <li key={n.url}>
                <a
                  href={n.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3 px-4 py-3 active:bg-white/[0.03] hover:bg-white/[0.03] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-200 leading-snug">{n.title}</p>
                    <p className="text-xs text-gray-500 mt-1">
                      {n.source}{n.published ? ` · ${timeAgo(n.published)}` : ""}
                    </p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-gray-600 shrink-0 mt-0.5" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 pb-4 text-sm text-gray-500">No recent news for ${ticker.toUpperCase()}.</p>
        )}
      </section>

      {!loading && trades.length === 0 && (
        <div className="feed-card rounded-2xl p-8 text-center">
          <p className="text-gray-500">No trades posted for ${ticker.toUpperCase()} yet.</p>
        </div>
      )}

      {trades.map((t) => {
        const handle = t.profiles?.handle ?? "unknown";
        const trade: Trade = {
          id: t.id, traderId: t.user_id, ticker: t.ticker,
          direction: t.direction === "LONG" ? "Long" : "Short", shares: 0,
          time: timeAgo(t.created_at),
          createdAt: t.created_at,
          source: t.source ?? null,
          audioUrl: (t as { audio_url?: string | null }).audio_url ?? null,
          audioDuration: (t as { audio_duration?: number | null }).audio_duration ?? null,
          pnl: t.pnl, pnlPct: t.pnl_percent, notes: t.caption ?? "",
          likes: t.likes_count, comments: t.comments_count,
        };
        const trader: Trader = {
          id: t.user_id, handle, displayName: handle,
          initials: handle.slice(0, 2).toUpperCase(), color: "#6366F1",
          brokerage: t.profiles?.brokerage ?? "", verified: t.profiles?.verified ?? false,
          followers: 0, following: 0, winRate: 0, pnlMonth: 0, categories: [],
        };
        return (
          <TradeCard
            key={t.id}
            trade={trade}
            trader={trader}
            imageUrl={t.image_url ?? undefined}
            avatarUrl={t.profiles?.avatar_url ?? undefined}
            strategy={t.strategy ?? undefined}
            likedByMe={t.liked_by_me}
          />
        );
      })}
    </div>
  );
}
