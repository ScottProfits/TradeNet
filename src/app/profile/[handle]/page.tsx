"use client";
import { useEffect, useState, useRef, useCallback, Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { useAuth, useClerk, useUser } from "@clerk/nextjs";
import { X, MessageSquare, Heart, TrendingUp, TrendingDown, FileText, Pin, PinOff, LogOut, Settings, MoreHorizontal, Ban, Flag, Hash, Trash2 } from "lucide-react";
import BackButton from "@/components/ui/BackButton";
import FounderBadge from "@/components/ui/FounderBadge";
import BadgeDisplay from "@/components/ui/BadgeDisplay";
import JournalSection from "@/components/profile/JournalSection";
import { useRouter } from "next/navigation";
import TradeCard from "@/components/feed/TradeCard";
import PostCard from "@/components/feed/PostCard";
import { RealPost, realTradeToCardProps, type RealTrade } from "@/lib/tradeCardProps";
import type { Reposter } from "@/components/feed/Repost";
import { Trade as TradeCardTrade, Trader } from "@/types";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SafeAvatar, { avatarSrc } from "@/components/ui/SafeAvatar";
import { clsx } from "clsx";
import Link from "next/link";
import RithmicConnectModal from "@/components/brokers/RithmicConnectModal";
import WatchlistSection from "@/components/profile/WatchlistSection";
import { timeAgo } from "@/lib/timeAgo";
import { isVideoUrl } from "@/lib/isVideoUrl";
import { WEB_ONLY } from "@/lib/paidContent";
import { demoProfileData, demoLikedItems } from "@/lib/demoData";
import CandleLoader from "@/components/ui/CandleLoader";

function nameSizeClass(name: string): string {
  const len = name.length;
  if (len <= 12) return "text-lg";
  if (len <= 18) return "text-base";
  if (len <= 24) return "text-sm";
  return "text-xs";
}

function extractHandle(val: string): string {
  // Strip a leading "@" up front — otherwise "@handle" parses as a URL with
  // userinfo syntax (https://@handle), which silently mangles the result.
  const cleaned = val.trim().replace(/^@/, "");
  // Strip common domain prefixes and extract just the username/handle
  try {
    const url = cleaned.includes("://") ? new URL(cleaned) : new URL(`https://${cleaned}`);
    // pathname is like "/@scottprofits" or "/scottprofits" or "/channel/UCxxx"
    const parts = url.pathname.replace(/^\//, "").split("/");
    const handle = parts[0].replace(/^@/, "") || cleaned;
    return `@${handle}`;
  } catch {
    // Not a URL — treat as bare username
    return `@${cleaned}`;
  }
}

interface FollowUser {
  id: string;
  handle: string;
  avatar_url: string | null;
  verified: boolean;
}

interface Profile {
  id: string;
  handle: string;
  full_name: string;
  avatar_url: string;
  bio: string;
  brokerage: string;
  trading_style: string;
  win_rate: number;
  pnl_month: number;
  verified: boolean;
  pinned_trade_id?: string | null;
  logo_url?: string | null;
  instagram?: string;
  tiktok?: string;
  discord?: string;
  youtube?: string;
  website?: string;
  twitter?: string;
  product_link_url?: string | null;
  product_link_label?: string | null;
}

interface Trade {
  id: string;
  ticker: string;
  direction: "LONG" | "SHORT";
  entry: number;
  exit: number;
  pnl: number;
  pnl_percent: number;
  caption: string;
  image_url: string | null;
  likes_count: number;
  created_at: string;
  source?: string | null;
}

interface ProfileChannel {
  id: string;
  name: string;
  slug: string;
  avatar_url: string | null;
  price_cents: number | null;
  member_count: number;
}

interface ProfileData {
  profile: Profile;
  trades: Trade[];
  posts: RealPost[];
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
  isOwner: boolean;
  channels?: ProfileChannel[];
}

interface LikedItem {
  type: "trade" | "post";
  id: string;
  created_at: string;
  // trade fields
  ticker?: string;
  direction?: string;
  pnl?: number;
  pnl_percent?: number;
  caption?: string;
  // post fields
  content?: string;
  image_url?: string | null;
  likes_count?: number;
  profiles?: { handle: string; avatar_url: string; verified: boolean };
}

type FollowLists = {
  followers: FollowUser[];
  following: FollowUser[];
  status: Record<string, boolean>; // do I follow them
  followsMe: Record<string, boolean>; // do they follow me
};
const followListCache = new Map<string, FollowLists>();
const followListInflight = new Map<string, Promise<FollowLists | null>>();
function loadFollowLists(handle: string, fresh = false): Promise<FollowLists | null> {
  if (!fresh && followListCache.has(handle)) return Promise.resolve(followListCache.get(handle)!);
  const pending = followListInflight.get(handle);
  if (pending) return pending;
  const p = fetch(`/api/profile/${handle}/followers`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: FollowLists | null) => {
      if (d) followListCache.set(handle, { followers: d.followers ?? [], following: d.following ?? [], status: d.status ?? {}, followsMe: d.followsMe ?? {} });
      return followListCache.get(handle) ?? null;
    })
    .catch(() => null)
    .finally(() => followListInflight.delete(handle));
  followListInflight.set(handle, p);
  return p;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfilePageInner />
    </Suspense>
  );
}

// Keep the last-seen profile per handle so revisiting paints instantly
// while the fresh copy loads in the background.
const profileCache = new Map<string, ProfileData>();

function ProfilePageInner() {
  const { handle } = useParams<{ handle: string }>();
  const searchParams = useSearchParams();
  const isDemo = searchParams.get("demo") === "1";
  const { userId } = useAuth();
  const { signOut, openUserProfile } = useClerk();
  const { user } = useUser();
  const router = useRouter();

  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [rithmicModalOpen, setRithmicModalOpen] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<ProfileData | null>(
    isDemo ? (demoProfileData as unknown as ProfileData) : profileCache.get(handle) ?? null
  );
  const [notFound, setNotFound] = useState(false);
  const [following, setFollowing] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Seed from the cached profile so it never flashes 0 before the fetch lands.
  const [followerCount, setFollowerCount] = useState(
    isDemo ? demoProfileData.followersCount : profileCache.get(handle)?.followersCount ?? 0
  );
  const [modal, setModal] = useState<"followers" | "following" | null>(null);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [modalUsers, setModalUsers] = useState<FollowUser[]>([]);
  const [modalLoading, setModalLoading] = useState(false);
  const [modalFollowStatus, setModalFollowStatus] = useState<Record<string, boolean>>({});
  const [modalFollowsMe, setModalFollowsMe] = useState<Record<string, boolean>>({});
  const [modalFollowLoading, setModalFollowLoading] = useState<Record<string, boolean>>({});
  const [likedItems, setLikedItems] = useState<LikedItem[]>(isDemo ? (demoLikedItems as unknown as LikedItem[]) : []);
  const [pinnedTradeId, setPinnedTradeId] = useState<string | null>(isDemo ? demoProfileData.profile.pinned_trade_id : null);
  const [tradeVisibility, setTradeVisibility] = useState<Record<string, boolean>>({});
  const [tradeHistoryTab, setTradeHistoryTab] = useState<"history" | "videos">("history");
  type RepostItem =
    | ({ type: "trade"; repostId: string; repostedBy: Reposter; repostedAt: string } & RealTrade)
    | ({ type: "post"; repostId: string; repostedBy: Reposter; repostedAt: string } & RealPost);
  const [reposts, setReposts] = useState<RepostItem[]>([]);
  const [myReposts, setMyReposts] = useState<Set<string>>(new Set());
  // Cursor pagination for trade/post history — same reasoning as the feed
  // (src/app/feed/page.tsx): keep each page small so the DOM/image count
  // doesn't overwhelm WebKit's tile compositor. Trades and posts get their
  // own cursors, not one shared "oldest overall" cursor — they can have
  // very different age distributions, so a single shared cursor can
  // silently skip items that fall between the two tables' real boundaries.
  const HISTORY_PAGE_SIZE = 20;
  const historyTradesCursorRef = useRef<string | null>(null);
  const historyPostsCursorRef = useRef<string | null>(null);
  const historyTradesHasMoreRef = useRef(true);
  const historyPostsHasMoreRef = useRef(true);
  const historyLoadingMoreRef = useRef(false);
  const historySentinelRef = useRef<HTMLDivElement>(null);

  function oldestOf(items: { created_at: string }[]): string | null {
    if (!items.length) return null;
    return items.reduce((oldest, i) => (i.created_at < oldest ? i.created_at : oldest), items[0].created_at);
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    if (isDemo) return;
    // Handle changed — swap to that profile's cached copy (or nothing) so we
    // never show the previous person's data while the new one loads.
    const cached = profileCache.get(handle);
    setData(cached ?? null);
    setFollowerCount(cached?.followersCount ?? 0);
    setFollowing(cached?.isFollowing ?? false);
    setNotFound(false);
    // Warm the followers/following lists in the background so opening them
    // is instant.
    void loadFollowLists(handle);
    fetch(`/api/profile/${handle}`)
      .then((r) => {
        if (r.status === 404) { setNotFound(true); return null; }
        return r.json();
      })
      .then((d) => {
        if (!d) return;
        setData(d);
        profileCache.set(handle, d);
        setFollowerCount(d.followersCount);
        setFollowing(d.isFollowing ?? false);
        setPinnedTradeId(d.profile.pinned_trade_id ?? null);
        const vis: Record<string, boolean> = {};
        for (const t of d.trades) vis[t.id] = (t as any).is_public !== false;
        setTradeVisibility(vis);

        historyTradesCursorRef.current = oldestOf(d.trades);
        historyPostsCursorRef.current = oldestOf(d.posts);
        historyTradesHasMoreRef.current = d.trades.length === HISTORY_PAGE_SIZE;
        historyPostsHasMoreRef.current = d.posts.length === HISTORY_PAGE_SIZE;
      });
  }, [handle, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    fetch(`/api/reposts?handle=${handle}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: RepostItem[]) => setReposts(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, [handle, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    fetch("/api/repost?mine=1")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: { target_type: string; target_id: string }[]) => {
        setMyReposts(new Set(rows.map((x) => `${x.target_type}:${x.target_id}`)));
      })
      .catch(() => {});
  }, [isDemo]);

  const loadMoreHistory = useCallback(async () => {
    if (isDemo || historyLoadingMoreRef.current) return;
    if (!historyTradesHasMoreRef.current && !historyPostsHasMoreRef.current) return;
    historyLoadingMoreRef.current = true;
    try {
      // Always send both cursors, even for an exhausted type — querying
      // "older than the last known item" on an already-exhausted source
      // just correctly returns empty again, which is harmless. Omitting it
      // instead would restart that source from the top and reintroduce
      // duplicates.
      const params = new URLSearchParams();
      if (historyTradesCursorRef.current) params.set("beforeTrades", historyTradesCursorRef.current);
      if (historyPostsCursorRef.current) params.set("beforePosts", historyPostsCursorRef.current);
      const res = await fetch(`/api/profile/${handle}?${params.toString()}`);
      if (res.ok) {
        const { trades: newTrades, posts: newPosts } = await res.json();
        historyTradesHasMoreRef.current = newTrades.length === HISTORY_PAGE_SIZE;
        historyPostsHasMoreRef.current = newPosts.length === HISTORY_PAGE_SIZE;
        if (newTrades.length) historyTradesCursorRef.current = oldestOf(newTrades);
        if (newPosts.length) historyPostsCursorRef.current = oldestOf(newPosts);
        if (newTrades.length || newPosts.length) {
          setData((prev) => {
            if (!prev) return prev;
            return { ...prev, trades: [...prev.trades, ...newTrades], posts: [...prev.posts, ...newPosts] };
          });
          setTradeVisibility((prev) => {
            const vis = { ...prev };
            for (const t of newTrades) vis[t.id] = (t as { is_public?: boolean }).is_public !== false;
            return vis;
          });
        }
      }
    } catch { /* silently fail */ }
    historyLoadingMoreRef.current = false;
  }, [handle, isDemo]);

  // `data` is in the deps because the sentinel div doesn't exist in the DOM
  // until profile data has actually loaded — without it, the effect's first
  // run finds historySentinelRef.current still null, bails out, and never
  // gets another chance to attach once the sentinel actually renders.
  useEffect(() => {
    const el = historySentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMoreHistory(); },
      { rootMargin: "600px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [tradeHistoryTab, data, loadMoreHistory]);

  useEffect(() => {
    if (isDemo) return;
    if (!data || !userId || userId !== data.profile.id) return;
    fetch("/api/liked")
      .then((r) => r.ok ? r.json() : [])
      .then(setLikedItems);
  }, [data, userId, isDemo]);

  async function handleFollow() {
    if (followLoading) return;
    if (isDemo) {
      setFollowing((f) => !f);
      setFollowerCount((c) => c + (following ? -1 : 1));
      return;
    }
    if (!userId) return;
    setFollowLoading(true);
    const next = !following;
    setFollowing(next);
    setFollowerCount((c) => c + (next ? 1 : -1));
    try {
      await fetch("/api/follow", {
        method: next ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetHandle: handle }),
      });
    } catch {
      setFollowing(!next);
      setFollowerCount((c) => c + (next ? -1 : 1));
    }
    setFollowLoading(false);
  }

  useEffect(() => {
    if (isDemo || !userId || !data?.profile?.id || data.isOwner) return;
    fetch("/api/blocks")
      .then((r) => (r.ok ? r.json() : []))
      .then((ids: string[]) => setBlocked(Array.isArray(ids) && ids.includes(data.profile.id)))
      .catch(() => {});
  }, [isDemo, userId, data?.profile?.id, data?.isOwner]);

  async function toggleBlock() {
    if (isDemo || !data?.profile?.id) return;
    setMenuOpen(false);
    const next = !blocked;
    if (next && !confirm(`Block @${handle}? You won't see their messages or trades, and they can't message you.`)) return;
    setBlocked(next);
    if (next) { setFollowing(false); }
    await fetch("/api/blocks", {
      method: next ? "POST" : "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: data.profile.id }),
    }).catch(() => setBlocked(!next));
  }

  async function reportUser() {
    if (isDemo || !data?.profile?.id) return;
    setMenuOpen(false);
    const reason = prompt(`Report @${handle} — what's the issue?`);
    if (reason === null) return;
    await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "user", targetId: data.profile.id, reason }),
    }).catch(() => {});
    alert("Thanks — our team will review this within 24 hours.");
  }

  async function toggleVisibility(tradeId: string) {
    const next = !tradeVisibility[tradeId];
    setTradeVisibility((v) => ({ ...v, [tradeId]: next }));
    if (isDemo) return;
    await fetch(`/api/trades/${tradeId}/visibility`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_public: next }),
    });
  }

  async function handlePin(tradeId: string) {
    const next = pinnedTradeId === tradeId ? null : tradeId;
    setPinnedTradeId(next);
    if (isDemo) return;
    await fetch("/api/pin-trade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tradeId }),
    });
  }

  async function openModal(type: "followers" | "following") {
    setModal(type);
    const cachedLists = followListCache.get(handle);
    setModalUsers(cachedLists ? (type === "followers" ? cachedLists.followers : cachedLists.following) : []);
    setModalFollowStatus(cachedLists?.status ?? {});
    setModalFollowsMe(cachedLists?.followsMe ?? {});
    if (isDemo) {
      setModalUsers([
        { id: "demo-twolfgang", handle: "twolfgang", avatar_url: "", verified: true },
        { id: "demo-mikefxpro", handle: "mikefxpro", avatar_url: "", verified: false },
        { id: "demo-sarahreads", handle: "sarahreads", avatar_url: "", verified: false },
      ]);
      setModalLoading(false);
      return;
    }
    // Cached lists show at once; refresh quietly behind them.
    setModalLoading(!cachedLists);
    const d = await loadFollowLists(handle, true);
    if (d) {
      setModalUsers(type === "followers" ? d.followers : d.following);
      setModalFollowStatus(d.status);
      setModalFollowsMe(d.followsMe);
    }
    setModalLoading(false);
  }

  async function handleModalFollow(targetId: string, targetHandle: string) {
    if (isDemo || modalFollowLoading[targetId]) return;
    const next = !modalFollowStatus[targetId];
    setModalFollowLoading((s) => ({ ...s, [targetId]: true }));
    setModalFollowStatus((s) => ({ ...s, [targetId]: next }));
    try {
      await fetch("/api/follow", {
        method: next ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetHandle }),
      });
    } catch {
      setModalFollowStatus((s) => ({ ...s, [targetId]: !next }));
    }
    setModalFollowLoading((s) => ({ ...s, [targetId]: false }));
  }

  if (notFound) {
    return (
      <div className="max-w-2xl mx-auto pt-20 text-center space-y-4">
        <p className="text-gray-400 text-lg">Trader not found.</p>
        <div className="flex justify-center">
          <BackButton />
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-2xl mx-auto pt-20 text-center">
        <div className="flex justify-center py-6"><CandleLoader size={28} /></div>
      </div>
    );
  }

  const { profile, trades, posts = [] } = data;
  const initials = profile.handle.slice(0, 2).toUpperCase();
  const totalPnl = trades.reduce((sum, t) => sum + t.pnl, 0);
  const winningTrades = trades.filter((t) => t.pnl > 0).length;
  const winRate = trades.length > 0 ? Math.round((winningTrades / trades.length) * 100) : 0;
  const avgPnl = trades.length > 0 ? totalPnl / trades.length : 0;
  const bestTrade = trades.length > 0 ? trades.reduce((best, t) => t.pnl > best.pnl ? t : best, trades[0]) : null;
  const isOwnProfile = data?.isOwner ?? false;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3 -mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton iconOnly className="text-gray-400 hover:text-white transition-colors" />
          <span className="text-lg font-semibold text-white truncate">@{profile.handle}</span>
        </div>
        {isOwnProfile && (
          <div ref={accountMenuRef} className="relative shrink-0">
            <button
              onClick={() => setAccountMenuOpen((o) => !o)}
              className="flex items-center gap-[3px] p-1.5 text-gray-500 hover:text-gray-300 transition-colors"
              aria-label="Account options"
            >
              <span className="w-[4px] h-[4px] rounded-[1px] bg-current" />
              <span className="w-[4px] h-[4px] rounded-[1px] bg-current" />
            </button>
            {accountMenuOpen && (
              <div className="absolute right-0 top-7 w-52 solid-menu rounded-2xl z-50 overflow-hidden">
                <div className="px-3 py-2 border-b border-[var(--border)]">
                  <p className="text-xs text-gray-500 truncate">{user?.primaryEmailAddress?.emailAddress}</p>
                </div>
                <button
                  onClick={() => { setAccountMenuOpen(false); openUserProfile(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-gray-300 hover:text-white hover:bg-white/5 transition-colors text-left"
                >
                  <Settings className="w-4 h-4" />
                  Manage account
                </button>
                <Link
                  href="/settings?delete=1"
                  onClick={() => setAccountMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-gray-300 hover:text-white hover:bg-white/5 transition-colors text-left"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete account
                </Link>
                <button
                  onClick={() => {
                    setAccountMenuOpen(false);
                    localStorage.removeItem("ryzr_profile_avatar");
                    localStorage.removeItem("ryzr_profile_handle");
                    signOut(() => router.push("/"));
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-red-400 hover:text-red-300 hover:bg-white/5 transition-colors text-left"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Profile header */}
      <div className="feed-card rounded-2xl p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0 flex-1">
          <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
            <button
              onClick={() => profile.avatar_url && setAvatarOpen(true)}
              className={`w-24 h-24 rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold text-3xl ${profile.avatar_url ? "cursor-pointer hover:opacity-90 transition-opacity" : "cursor-default"}`}
            >
              {profile.avatar_url && !avatarLoadFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarSrc(profile.avatar_url)}
                  alt={profile.handle}
                  className="w-24 h-24 rounded-full object-cover"
                  onError={() => setAvatarLoadFailed(true)}
                />
              ) : initials}
            </button>
            {profile.verified && (
              <span className="flex items-center gap-1 bg-[var(--green)]/10 border border-[var(--green)]/30 rounded-full px-2 py-0.5">
                <VerifiedBadge className="w-3 h-3" />
                <span className="text-xs text-[var(--green)] font-semibold">Verified</span>
              </span>
            )}
            {profile.handle === "scottprofits" && <FounderBadge />}
            {profile.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.logo_url} alt="brand logo" className="w-12 h-12 object-contain mt-1" style={{ mixBlendMode: "screen" }} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {profile.full_name && <p className={clsx(nameSizeClass(profile.full_name), "text-gray-300 truncate")}>{profile.full_name}</p>}
            <div className="flex flex-col items-center gap-1 mt-1 w-fit">
              {profile.trading_style && (
                <span className="flex items-center text-xs leading-none bg-white/5 border border-[var(--border)] text-gray-400 px-2 py-1 rounded-full whitespace-nowrap">
                  {profile.trading_style}
                </span>
              )}
              {profile.brokerage && profile.brokerage !== "Other" && (
                <span className="flex items-center text-xs leading-none text-gray-500 whitespace-nowrap">{profile.brokerage}</span>
              )}
            </div>
          </div>
          </div>

          <div className="flex gap-2 flex-shrink-0 items-start">
            {isOwnProfile ? (
              <div className="flex flex-col items-end gap-2">
                <Link
                  href="/messages"
                  aria-label="Messages"
                  className="w-9 h-9 flex items-center justify-center rounded-full solid-menu text-gray-300 hover:text-white transition-colors shrink-0"
                >
                  <MessageSquare className="w-4 h-4" />
                </Link>
                <Link href="/settings" className="px-4 py-2 text-sm font-medium border border-[var(--border)] text-gray-400 hover:text-white rounded-lg transition-colors whitespace-nowrap">
                  Edit Profile
                </Link>
                <button
                  onClick={() => setWatchlistOpen(true)}
                  className="px-4 py-2 text-sm font-medium border border-[var(--border)] text-gray-400 hover:text-white rounded-lg transition-colors text-left whitespace-nowrap"
                >
                  Watchlist
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-end gap-2">
                <button
                  onClick={handleFollow}
                  disabled={followLoading}
                  className={clsx(
                    "px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap",
                    following
                      ? "bg-[var(--green)]/20 text-[var(--green)] border border-[var(--green)]/40"
                      : "bg-[var(--green)] text-black hover:bg-[var(--green)]/90"
                  )}
                >
                  {following ? "Following ✓" : "Follow"}
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={() => router.push(`/messages/${handle}`)}
                    className="p-1.5 sm:p-2 border border-[var(--border)] text-gray-400 hover:text-white rounded-lg transition-colors shrink-0"
                    title="Send message"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                  <div className="relative shrink-0">
                    <button
                      onClick={() => setMenuOpen((o) => !o)}
                      className="p-1.5 sm:p-2 border border-[var(--border)] text-gray-400 hover:text-white rounded-lg transition-colors"
                      title="More"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {menuOpen && (
                      <>
                        <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                        <div className="absolute right-0 top-full mt-1 z-50 w-44 rounded-xl glass-card border border-[var(--border)] overflow-hidden">
                          <button onClick={reportUser} className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-gray-300 hover:bg-white/5 text-left">
                            <Flag className="w-4 h-4 text-yellow-500" /> Report
                          </button>
                          <button onClick={toggleBlock} className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-left hover:bg-white/5 border-t border-[var(--border)] text-red-400">
                            <Ban className="w-4 h-4" /> {blocked ? "Unblock" : "Block"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {profile.bio && <p className="text-gray-300 text-sm mt-4 text-left leading-relaxed break-words whitespace-pre-wrap">{profile.bio}</p>}

        {/* Product link — a dedicated button, distinct from the plain
            social-link chips below, for something the trader sells. */}
        {profile.product_link_url && (
          <a
            href={profile.product_link_url.startsWith("http") ? profile.product_link_url : `https://${profile.product_link_url}`}
            target="_blank"
            rel="noopener noreferrer"
            className="web-only mt-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--green)] text-black text-xs font-semibold hover:opacity-90 transition-opacity"
          >
            🔗 {profile.product_link_label || "View Product"}
          </a>
        )}

        {/* Social links */}
        {(() => {
          const SOCIALS = [
            { key: "instagram", icon: "📸", prefix: "IG", buildUrl: (v: string) => `https://instagram.com/${extractHandle(v).replace(/^@/, "")}` },
            { key: "tiktok", icon: "🎵", prefix: "TT", buildUrl: (v: string) => `https://tiktok.com/@${extractHandle(v).replace(/^@/, "")}` },
            { key: "twitter", icon: "𝕏", prefix: "X", buildUrl: (v: string) => `https://x.com/${extractHandle(v).replace(/^@/, "")}` },
            { key: "discord", icon: "🎮", prefix: "Discord", buildUrl: (v: string) => v.startsWith("http") ? v : `https://${v}` },
            { key: "youtube", icon: "▶️", prefix: "YT", buildUrl: (v: string) => `https://youtube.com/@${extractHandle(v).replace(/^@/, "")}` },
            { key: "website", icon: "🌐", prefix: "", buildUrl: (v: string) => v.startsWith("http") ? v : `https://${v}` },
          ];
          const active = SOCIALS.filter((s) => profile[s.key as keyof typeof profile]);
          if (!active.length) return null;
          return (
            <div className="mt-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-600 mb-1.5">Links</p>
              <div className="flex flex-wrap gap-2">
                {active.map((s) => {
                  const val = profile[s.key as keyof typeof profile] as string;
                  const handle = extractHandle(val);
                  const label = s.prefix ? `${s.prefix}/${handle.replace(/^@/, "")}` : handle;
                  return (
                    <a key={s.key} href={s.buildUrl(val)} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-1.5 bg-white/5 border border-white/10 hover:border-white/25 text-gray-400 hover:text-white text-xs font-medium px-3 py-1.5 rounded-full transition-colors">
                      <span>{s.icon}</span>
                      {label}
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Channels this trader runs */}
        {data.channels && data.channels.length > 0 && (
          <div className="mt-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-gray-600 mb-1.5">Ryzr channels</p>
            <div className="flex flex-wrap gap-2">
              {data.channels.map((ch) => {
                const paid = !!ch.price_cents && ch.price_cents > 0;
                return (
                  <Link
                    key={ch.id}
                    href={`/rooms/${ch.slug}`}
                    className={`${paid && !isOwnProfile ? WEB_ONLY : ""} flex items-center gap-1.5 bg-[var(--green)]/[0.08] border border-[var(--green)]/25 hover:border-[var(--green)]/50 hover:bg-[var(--green)]/[0.14] text-gray-200 hover:text-white text-xs font-medium px-3 py-1.5 rounded-full transition-colors`}
                  >
                    <Hash className="w-3 h-3 text-[var(--green)]" />
                    {ch.name}
                    <span className={paid ? "text-[var(--green)]" : "text-gray-500"}>
                      · {paid ? `$${(ch.price_cents! / 100).toFixed(ch.price_cents! % 100 ? 2 : 0)}/mo` : "Free"}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <BadgeDisplay handle={profile.handle} />

        {/* Stats row */}
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 mt-5 pt-5 border-t border-[var(--border)]">
          {/* Followers / Following get their own standout style — rounded,
              heavy numerals with a soft glow and spaced green labels. */}
          {([
            ["followers", followerCount, "Followers"],
            ["following", data.followingCount, "Following"],
          ] as const).map(([kind, count, label]) => (
            <button
              key={kind}
              onClick={() => openModal(kind)}
              className="text-center active:scale-95 hover:opacity-80 transition-all"
            >
              <p
                className="text-lg sm:text-xl font-bold italic leading-none tabular-nums bg-gradient-to-b from-white to-gray-300 bg-clip-text text-transparent pr-0.5"
                style={{
                  // Apple's New York serif in italic — an elegant, slightly
                  // script-like feel for just these two numbers.
                  fontFamily: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
                  filter: "drop-shadow(0 0 10px rgba(255,255,255,0.18))",
                }}
              >
                {count.toLocaleString()}
              </p>
              <p
                className="mt-1.5 text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--green)]/85"
                style={{ fontFamily: 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif' }}
              >
                {label}
              </p>
            </button>
          ))}
          <div className="text-center">
            <p className="font-bold text-white text-base sm:text-lg">{trades.length}</p>
            <p className="text-[10px] sm:text-xs text-gray-500">Trades</p>
          </div>
          <div className="text-center">
            <p className={clsx("font-bold text-base sm:text-lg", totalPnl >= 0 ? "text-[var(--green)] glow-green" : "text-[var(--red)] glow-red")}>
              {totalPnl >= 0 ? "+" : ""}${Math.abs(totalPnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}
            </p>
            <p className="text-[10px] sm:text-xs text-gray-500">Total P&L</p>
          </div>
          <div className="text-center">
            <p className="font-bold text-white text-base sm:text-lg">{winRate}%</p>
            <p className="text-[10px] sm:text-xs text-gray-500">Win Rate</p>
          </div>
          <div className="text-center">
            <p className={clsx("font-bold text-base sm:text-lg", avgPnl >= 0 ? "text-[var(--green)] glow-green" : "text-[var(--red)] glow-red")}>
              {trades.length > 0 ? `${avgPnl >= 0 ? "+" : ""}$${Math.abs(avgPnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "—"}
            </p>
            <p className="text-[10px] sm:text-xs text-gray-500">Avg P&L</p>
          </div>
          <div className="text-center">
            <p className={clsx("font-bold text-base sm:text-lg", bestTrade && bestTrade.pnl >= 0 ? "text-[var(--green)] glow-green" : "text-[var(--red)] glow-red")}>
              {bestTrade ? `+$${Math.abs(bestTrade.pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "—"}
            </p>
            <p className="text-[10px] sm:text-xs text-gray-500">Best Trade</p>
          </div>
        </div>
      </div>

      {/* Trade history */}
      <div className="space-y-3">
        <div className="feed-card flex gap-1 rounded-xl p-1 w-fit">
          <button
            onClick={() => setTradeHistoryTab("history")}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wide transition-colors",
              tradeHistoryTab === "history" ? "bg-[var(--green)]/15 text-[var(--green)]" : "text-gray-500 hover:text-gray-300"
            )}
          >
            Trade History
          </button>
          <button
            onClick={() => setTradeHistoryTab("videos")}
            className={clsx(
              "px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wide transition-colors",
              tradeHistoryTab === "videos" ? "bg-[var(--green)]/15 text-[var(--green)]" : "text-gray-500 hover:text-gray-300"
            )}
          >
            Trader Videos
          </button>
        </div>

        {(() => {
          type HistoryItem =
            | ({ kind: "trade" } & Trade)
            | ({ kind: "post" } & RealPost)
            | ({ kind: "repost" } & RepostItem);
          // Reposts keep the original post's created_at on the card, but are
          // ordered in the list by when they were reposted (sortAt).
          const sortAt = (i: HistoryItem) => (i.kind === "repost" ? i.repostedAt : i.created_at);
          const merged: HistoryItem[] = [
            ...trades.map((t) => ({ kind: "trade" as const, ...t })),
            ...posts.map((p) => ({ kind: "post" as const, ...p })),
            ...reposts.map((r) => ({ kind: "repost" as const, ...r })),
          ].sort((a, b) => new Date(sortAt(b)).getTime() - new Date(sortAt(a)).getTime());

          const displayedItems = tradeHistoryTab === "videos" ? merged.filter((item) => isVideoUrl(item.image_url)) : merged;

          return (
            <>
              <h2 className="font-semibold text-white">
                {tradeHistoryTab === "videos" ? "Trader Videos" : "Trade history"} ({displayedItems.length})
              </h2>

              {displayedItems.length === 0 && (
                <div className="feed-card rounded-2xl p-8 text-center">
                  <p className="text-gray-500 text-sm">
                    {tradeHistoryTab === "videos" ? "No videos posted yet." : "No trades posted yet."}
                  </p>
                </div>
              )}

              {[...displayedItems]
          .sort((a, b) => {
            if (a.kind === "trade" && a.id === pinnedTradeId) return -1;
            if (b.kind === "trade" && b.id === pinnedTradeId) return 1;
            return 0;
          })
          .map((item) => {
            if (item.kind === "repost") {
              const mine =
                (item as { reposted_by_me?: boolean }).reposted_by_me || myReposts.has(`${item.type}:${item.id}`);
              if (item.type === "post") {
                return <PostCard key={item.repostId} post={item} repostedBy={item.repostedBy} repostedByMe={mine} />;
              }
              const { trade, trader } = realTradeToCardProps(item);
              return (
                <TradeCard
                  key={item.repostId}
                  trade={trade}
                  trader={trader}
                  imageUrl={item.image_url ?? undefined}
                  avatarUrl={item.profiles?.avatar_url ?? undefined}
                  strategy={item.strategy ?? undefined}
                  likedByMe={item.liked_by_me}
                  verifiedPnl={item.verified_pnl}
                  entry={item.entry}
                  exit={item.exit}
                  rawShares={item.shares ?? 0}
                  repostedBy={item.repostedBy}
                  repostedByMe={mine}
                  repostCount={item.reposts_count ?? 0}
                />
              );
            }
            if (item.kind === "post") {
              return <PostCard key={item.id} post={item} repostedByMe={myReposts.has(`post:${item.id}`)} />;
            }
            const t = item;
            const isPinned = t.id === pinnedTradeId;
            const tradeObj: TradeCardTrade = {
              id: t.id,
              traderId: profile.id,
              ticker: t.ticker,
              direction: t.direction === "LONG" ? "Long" : "Short",
              shares: 0,
              time: timeAgo(t.created_at),
              createdAt: t.created_at,
              source: t.source ?? null,
              audioUrl: (t as { audio_url?: string | null }).audio_url ?? null,
              audioDuration: (t as { audio_duration?: number | null }).audio_duration ?? null,
              pnl: t.pnl,
              pnlPct: t.pnl_percent,
              notes: t.caption ?? "",
              likes: (t as { likes_count?: number }).likes_count ?? 0,
              comments: (t as { comments_count?: number }).comments_count ?? 0,
            };
            const traderObj: Trader = {
              id: profile.id,
              handle: profile.handle,
              displayName: profile.full_name || profile.handle,
              initials: profile.handle.slice(0, 2).toUpperCase(),
              color: "#6366F1",
              brokerage: profile.brokerage ?? "",
              verified: profile.verified,
              followers: 0, following: 0, winRate: 0, pnlMonth: 0, categories: [],
            };
            return (
              <div key={t.id} className="relative">
                {isPinned && (
                  <div className="flex items-center gap-1.5 text-xs text-amber-400 font-semibold mb-1 ml-1">
                    <Pin className="w-3 h-3" />
                    Pinned trade
                  </div>
                )}
                <TradeCard
                  trade={tradeObj}
                  trader={traderObj}
                  imageUrl={t.image_url ?? undefined}
                  avatarUrl={profile.avatar_url ?? undefined}
                  strategy={(t as { strategy?: string }).strategy ?? undefined}
                  likedByMe={(t as { liked_by_me?: boolean }).liked_by_me}
                  repostedByMe={myReposts.has(`trade:${t.id}`)}
                  repostCount={(t as { reposts_count?: number }).reposts_count ?? 0}
                  headerExtra={
                    isOwnProfile ? (
                      <button
                        onClick={() => handlePin(t.id)}
                        className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-colors ${
                          isPinned
                            ? "bg-amber-400/20 text-amber-400 border-amber-400/40 hover:bg-amber-400/10"
                            : "bg-white/5 text-gray-500 border-[var(--border)] hover:text-amber-400 hover:border-amber-400/40"
                        }`}
                      >
                        {isPinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                        {isPinned ? "Unpin" : "Pin"}
                      </button>
                    ) : undefined
                  }
                />
              </div>
            );
              })}
              <div ref={historySentinelRef} />
            </>
          );
        })()}
      </div>

      {/* Liked posts — only visible to profile owner */}
      {isOwnProfile && (
        <div className="space-y-3">
          <h2 className="font-semibold text-white flex items-center gap-2">
            <Heart className="w-4 h-4 text-pink-400 fill-current" /> Liked ({likedItems.length})
          </h2>

          {likedItems.length === 0 ? (
            <div className="feed-card rounded-2xl p-8 text-center">
              <p className="text-gray-500 text-sm">Nothing liked yet.</p>
            </div>
          ) : (
            <div className="feed-card rounded-2xl overflow-hidden divide-y divide-[var(--border)]">
              {likedItems.map((item) => (
                <div key={item.id} className="flex items-start gap-3 p-4 hover:bg-white/[0.02] transition-colors">
                  <SafeAvatar src={item.profiles?.avatar_url} alt="" initials={item.profiles?.handle ?? "?"} className="w-9 h-9 text-xs" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <Link href={`/profile/${item.profiles?.handle}`} className="text-sm font-semibold text-white hover:text-[var(--green)] transition-colors">
                        @{item.profiles?.handle}
                      </Link>
                      {item.type === "trade" ? (
                        <span className={clsx("text-xs px-2 py-0.5 rounded-full font-semibold", (item.pnl ?? 0) >= 0 ? "bg-[var(--green)]/20 text-[var(--green)]" : "bg-[var(--red)]/20 text-[var(--red)]")}>
                          {(item.pnl ?? 0) >= 0 ? "+" : ""}${Math.abs(item.pnl ?? 0).toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-gray-500 flex items-center gap-1">
                          <FileText className="w-3 h-3" /> post
                        </span>
                      )}
                      <span className="text-xs text-gray-600 ml-auto">{new Date(item.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                    </div>
                    {item.type === "trade" ? (
                      <div className="flex items-center gap-1.5">
                        {(item.direction === "LONG" || item.direction === "Long")
                          ? <TrendingUp className="w-3.5 h-3.5 text-[var(--green)]" />
                          : <TrendingDown className="w-3.5 h-3.5 text-[var(--red)]" />}
                        <p className="text-sm text-gray-400">${item.ticker}{item.caption ? ` · ${item.caption.slice(0, 60)}${item.caption.length > 60 ? "…" : ""}` : ""}</p>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-400">{item.content?.slice(0, 80)}{(item.content?.length ?? 0) > 80 ? "…" : ""}</p>
                    )}
                  </div>
                  <Heart className="w-4 h-4 text-pink-400 fill-current shrink-0 mt-0.5" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Watchlist modal */}
      <WatchlistSection
        handle={profile.handle}
        isOwner={isOwnProfile}
        open={watchlistOpen}
        onClose={() => setWatchlistOpen(false)}
      />

      {/* Broker Connections — visible to everyone, Connect button only for owner */}
      <div className="space-y-3">
        <h2 className="font-semibold text-white text-sm flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[var(--green)]" /> Broker Connections
        </h2>
        <div
          className="rounded-2xl p-4 flex items-center justify-between"
          style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px solid rgba(255,255,255,0.07)",
          }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(0,200,150,0.1)", border: "1px solid rgba(0,200,150,0.2)" }}
            >
              <TrendingUp className="w-4 h-4 text-[#00C896]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Rithmic</p>
              <p className="text-[11px] text-gray-500">Futures broker — verified fills</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            {isOwnProfile ? (
              <button
                onClick={() => setRithmicModalOpen(true)}
                className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg transition-all"
                style={{
                  background: "rgba(0,200,150,0.12)",
                  border: "1px solid rgba(0,200,150,0.3)",
                  color: "#00C896",
                }}
              >
                Connect
              </button>
            ) : (
              <span className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg"
                style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.3)" }}>
                Not connected
              </span>
            )}
            {/* Rithmic attribution requirement */}
            <img src="/brokers/rithmic-logo-white.png" alt="Trading Platform by Rithmic" className="h-3 opacity-25" />
            <img src="/brokers/omne-logo-white.png" alt="Powered by OMNE" className="h-3 opacity-25" />
          </div>
        </div>
      </div>

      {/* Private journal — own profile only */}
      {isOwnProfile && <JournalSection />}

      {/* Followers / Following modal */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setModal(null)}>
          <div className="solid-menu rounded-2xl w-full max-w-sm max-h-[70vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
              <h2 className="font-bold text-white capitalize">{modal}</h2>
              <button onClick={() => setModal(null)} className="text-gray-500 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1 p-2">
              {modalLoading && <div className="flex justify-center py-6"><CandleLoader size={24} /></div>}
              {!modalLoading && modalUsers.length === 0 && (
                <p className="text-center text-gray-500 text-sm py-6">No {modal} yet.</p>
              )}
              {!modalLoading && modalUsers.map((u) => {
                const isFollowingUser = modalFollowStatus[u.id] ?? false;
                const isSelf = u.id === userId;
                return (
                  <div key={u.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-[var(--bg)] transition-colors">
                    <Link
                      href={`/profile/${u.handle}`}
                      onClick={() => setModal(null)}
                      className="flex items-center gap-3 min-w-0 flex-1"
                    >
                      <SafeAvatar src={u.avatar_url} alt={u.handle} initials={u.handle} className="w-10 h-10 text-sm" />
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-white truncate">@{u.handle}</span>
                        {u.verified && <VerifiedBadge className="w-3.5 h-3.5 flex-shrink-0" />}
                      </div>
                    </Link>
                    {!isSelf && (
                      <button
                        onClick={() => handleModalFollow(u.id, u.handle)}
                        disabled={modalFollowLoading[u.id]}
                        className={clsx(
                          "px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0",
                          isFollowingUser
                            ? "bg-[var(--green)]/20 text-[var(--green)] border border-[var(--green)]/40"
                            : "bg-[var(--green)] text-black hover:bg-[var(--green)]/90"
                        )}
                      >
                        {isFollowingUser
                          ? "Following ✓"
                          : // They follow you and you don't follow them back.
                            modalFollowsMe[u.id]
                            ? "Follow Back"
                            : "Follow"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Rithmic connect modal */}
      {rithmicModalOpen && (
        <RithmicConnectModal
          onClose={() => setRithmicModalOpen(false)}
          onSuccess={() => setRithmicModalOpen(false)}
        />
      )}

      {/* Avatar lightbox */}
      {avatarOpen && profile.avatar_url && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setAvatarOpen(false)}
        >
          {/* The small copy is already cached from the header, so it shows
              instantly; a sharper resized copy fades in over it. The
              full-size original (up to several MB) is never downloaded. */}
          <div
            className="relative w-[90vw] h-[90vw] max-w-lg max-h-[80vh] rounded-full overflow-hidden shadow-2xl bg-white/[0.06]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatarSrc(profile.avatar_url)} alt="" className="absolute inset-0 w-full h-full object-cover" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatarSrc(profile.avatar_url, 828)}
              alt={profile.handle}
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-200"
              onLoad={(e) => { e.currentTarget.style.opacity = "1"; }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
