"use client";
import { useEffect, useState, Suspense } from "react";
import { useCachedFetch, primeCache, peekCache } from "@/lib/useCachedFetch";
import { useSearchParams, useRouter } from "next/navigation";
import { Bell, Heart, UserPlus, MessageCircle, CornerDownRight, Star, Megaphone, DoorOpen } from "lucide-react";
import { RepostIcon } from "@/components/feed/Repost";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SafeAvatar from "@/components/ui/SafeAvatar";
import PullToRefresh from "@/components/ui/PullToRefresh";
import { demoNotifications } from "@/lib/demoData";

interface Notification {
  id: string;
  type: "follow" | "like" | "comment" | "reply" | "comment_like" | "message_like" | "explore" | "announcement" | "repost" | "channel_join" | "channel_join_request" | "channel_live";
  read: boolean;
  created_at: string;
  trade_id: string | null;
  post_id: string | null;
  comment_id: string | null;
  room_id?: string | null;
  room?: { name: string; slug: string } | null;
  preview?: { kind: "trade" | "post"; image: string | null; text: string; pnl?: number } | null;
  actor: { handle: string; avatar_url: string; verified: boolean };
}

function timeAgo(date: string) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function icon(type: string) {
  if (type === "like" || type === "message_like" || type === "comment_like") return <Heart className="w-4 h-4 text-pink-400 fill-current" />;
  if (type === "follow") return <UserPlus className="w-4 h-4 text-green-400" />;
  if (type === "explore") return <Star className="w-4 h-4 text-yellow-400 fill-current" />;
  if (type === "announcement") return <Megaphone className="w-4 h-4 text-[var(--green)]" />;
  if (type === "reply") return <CornerDownRight className="w-4 h-4 text-blue-400" />;
  if (type === "repost") return <RepostIcon className="w-4 h-4 text-[var(--green)]" />;
  if (type === "channel_join" || type === "channel_join_request") return <DoorOpen className="w-4 h-4 text-[var(--green)]" />;
  if (type === "channel_live") return <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />;
  return <MessageCircle className="w-4 h-4 text-blue-400" />;
}

function message(n: Notification) {
  if (n.type === "comment_like") return "liked your comment";
  if (n.type === "like" && !n.trade_id && n.post_id) return "liked your post";
  if (n.type === "like") return "liked your trade";
  if (n.type === "message_like") return "liked your message";
  if (n.type === "follow") return "started following you";
  if (n.type === "explore") return "You're featured on Explore right now";
  if (n.type === "announcement") return "🎉 Tradovate is now live! Connect it in Settings for a Verified P&L badge — read/fill-only, no order placement.";
  if (n.type === "channel_live") return `is live in ${n.room?.name ? `“${n.room.name}”` : "a channel"}`;
  if (n.type === "channel_join") return `joined ${n.room?.name ? `“${n.room.name}”` : "your channel"}`;
  if (n.type === "channel_join_request") return `asked to join ${n.room?.name ? `“${n.room.name}”` : "your channel"}`;
  if (n.type === "reply") return "replied to you";
  if (n.type === "repost" && !n.trade_id && n.post_id) return "reposted your post";
  if (n.type === "repost") return "reposted your trade";
  if (n.type === "comment" && !n.trade_id && n.post_id) return "commented on your post";
  return "commented on your trade";
}

export default function NotificationsPage() {
  return (
    <Suspense fallback={null}>
      <NotificationsPageInner />
    </Suspense>
  );
}

function NotificationsPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isDemo = searchParams.get("demo") === "1";
  // Row the user actually tapped — highlighted while it opens. (Plain :hover
  // sticks on iOS after any touch, so every row you scroll past lit up.)
  const [tappedId, setTappedId] = useState<string | null>(null);
  const { data, loading: fetchLoading, refetch, mutate } = useCachedFetch<Notification[]>(
    "notifications:list",
    isDemo ? null : "/api/notifications"
  );
  const notifs = isDemo ? demoNotifications : data ?? [];
  const setNotifs = mutate;
  const loading = isDemo ? false : fetchLoading;

  useEffect(() => {
    if (isDemo || !data) return;
    if (data.some((n) => !n.read)) {
      fetch("/api/notifications", { method: "PATCH" });
      mutate(data.map((n) => ({ ...n, read: true })));
    }
  }, [isDemo, data, mutate]);

  // Warm the destination behind each recent notification — its route code
  // and its data — so the first tap opens instantly instead of sitting on
  // "Loading..." (worst on a weak signal). Only the newest few, to stay light.
  useEffect(() => {
    if (isDemo || !data) return;
    const seen = new Set<string>();
    for (const n of data.slice(0, 8)) {
      const isTrade = !!n.trade_id && n.type !== "message_like";
      const id = isTrade ? n.trade_id : n.post_id;
      if (!id || n.type === "message_like" || n.room?.slug) continue;
      const key = `${isTrade ? "trade" : "post"}:${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      router.prefetch(isTrade ? `/trade/${id}` : `/post/${id}`);
      if (peekCache(key) === undefined) {
        fetch(isTrade ? `/api/trades/${id}` : `/api/posts/${id}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => { if (json) primeCache(key, json); })
          .catch(() => {});
      }
    }
  }, [isDemo, data, router]);

  const grouped = notifs.reduce<Record<string, Notification[]>>((acc, n) => {
    const date = new Date(n.created_at);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / 86400000);
    const key = diffDays === 0 ? "Today" : diffDays === 1 ? "Yesterday" : "Earlier";
    if (!acc[key]) acc[key] = [];
    acc[key].push(n);
    return acc;
  }, {});

  return (
    <PullToRefresh onRefresh={isDemo ? async () => {} : refetch}>
    <div className="max-w-xl mx-auto">
      <div className="flex items-center justify-between mb-6 pr-12 lg:pr-0">
        <h1 className="text-xl font-bold text-white">Notifications</h1>
        {notifs.length > 0 && (
          <button
            onClick={() => {
              fetch("/api/notifications", { method: "PATCH" });
              setNotifs((n) => (n ?? []).map((x) => ({ ...x, read: true })));
            }}
            className="text-xs text-gray-500 hover:text-white transition-colors"
          >
            Mark all read
          </button>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="glass-card rounded-2xl p-4 animate-pulse">
              <div className="flex gap-3">
                <div className="w-10 h-10 rounded-full bg-white/5" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 bg-white/5 rounded w-3/4" />
                  <div className="h-2 bg-white/5 rounded w-1/4" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : notifs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center mb-4">
            <Bell className="w-7 h-7 text-gray-600" />
          </div>
          <p className="text-gray-400 font-medium">No notifications yet</p>
          <p className="text-gray-600 text-sm mt-1">When someone likes, follows, or comments you&apos;ll see it here.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {["Today", "Yesterday", "Earlier"].map((group) => {
            const items = grouped[group];
            if (!items?.length) return null;
            return (
              <div key={group}>
                <p className="text-xs text-gray-600 uppercase tracking-widest font-semibold mb-3">{group}</p>
                <div className="glass-card rounded-2xl overflow-hidden divide-y divide-[var(--border)]">
                  {items.map((n) => {
                    const isExplore = n.type === "explore";
                    const isAnnouncement = n.type === "announcement";
                    const tradeHref = isAnnouncement
                      ? "/settings"
                      : isExplore
                      ? "/feed"
                      : n.room?.slug
                      ? `/rooms/${n.room.slug}${n.type === "channel_join_request" ? "/manage" : ""}`
                      : n.type === "message_like"
                      ? `/messages/${n.actor?.handle}`
                      : n.trade_id
                        ? `/trade/${n.trade_id}${n.comment_id ? `#comment-${n.comment_id}` : ""}`
                        : n.post_id
                          ? `/post/${n.post_id}`
                          : `/profile/${n.actor?.handle}`;
                    return (
                      <div
                        key={n.id}
                        // Tapping anywhere on the row opens the trade/post; the
                        // avatar and @handle keep their own profile links.
                        // Capture phase, so this runs before the inner links: show the
                        // highlight first, then navigate — destinations are prefetched
                        // and would otherwise open before the highlight is drawn.
                        onClickCapture={(e) => {
                          const link = (e.target as HTMLElement).closest("a");
                          const href = link?.getAttribute("href") ?? tradeHref;
                          if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let new-tab clicks through
                          e.preventDefault();
                          e.stopPropagation();
                          setTappedId(n.id);
                          setTimeout(() => router.push(href), 120);
                        }}
                        className={`flex items-start gap-3 px-4 py-4 transition-colors cursor-pointer [@media(hover:hover)]:hover:bg-white/5 ${
                          tappedId === n.id ? "bg-white/5" : ""
                        }`}
                      >
                        {isAnnouncement ? (
                          <Link href={tradeHref} className="relative shrink-0 w-10 h-10 rounded-full bg-[var(--green)]/10 flex items-center justify-center">
                            <Megaphone className="w-4 h-4 text-[var(--green)]" />
                          </Link>
                        ) : isExplore ? (
                          <Link href={tradeHref} className="relative shrink-0 w-10 h-10 rounded-full bg-yellow-400/10 flex items-center justify-center">
                            <Star className="w-4 h-4 text-yellow-400 fill-current" />
                          </Link>
                        ) : (
                          <Link href={`/profile/${n.actor?.handle}`} className="relative shrink-0">
                            <SafeAvatar src={n.actor?.avatar_url} alt={n.actor?.handle ?? ""} initials={n.actor?.handle ?? "?"} className="w-10 h-10 text-sm" />
                            <span className="absolute -bottom-0.5 -right-0.5 bg-[var(--card)] rounded-full p-0.5">
                              {icon(n.type)}
                            </span>
                          </Link>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-gray-200">
                            {!isExplore && !isAnnouncement && (
                              <>
                                <Link href={`/profile/${n.actor?.handle}`} className="font-semibold text-white hover:text-[var(--green)] transition-colors">
                                  @{n.actor?.handle}
                                </Link>
                                {n.actor?.verified && <VerifiedBadge className="w-3 h-3 inline ml-1" />}
                                {" "}
                              </>
                            )}
                            <Link href={tradeHref} className="hover:text-white transition-colors">
                              {message(n)}
                            </Link>
                          </p>
                          <p className="text-xs text-gray-500 mt-0.5">{timeAgo(n.created_at)}</p>
                        </div>
                        {n.preview && (
                          <Link
                            href={tradeHref}
                            aria-label="Open"
                            className="shrink-0 w-14 h-14 rounded-lg overflow-hidden border border-white/10 bg-white/[0.04] flex items-center justify-center"
                          >
                            {n.preview.image && !/\.(mp4|mov|webm|m4v)(\?|$)/i.test(n.preview.image) ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={n.preview.image} alt="" className="w-full h-full object-cover" />
                            ) : n.preview.kind === "trade" ? (
                              <span
                                className={`text-[10px] font-bold leading-tight text-center px-1 ${
                                  (n.preview.pnl ?? 0) >= 0 ? "text-[var(--green)]" : "text-[var(--red)]"
                                }`}
                              >
                                {n.preview.text}
                              </span>
                            ) : (
                              <span className="text-[9px] leading-tight text-gray-400 px-1 line-clamp-4 text-left">
                                {n.preview.text || "Post"}
                              </span>
                            )}
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
    </PullToRefresh>
  );
}
