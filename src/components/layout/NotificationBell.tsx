"use client";
import { useState, useEffect, useRef } from "react";
import { Bell, Heart, UserPlus, MessageCircle, CornerDownRight, Star, DoorOpen, Radio, Repeat2 } from "lucide-react";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SafeAvatar from "@/components/ui/SafeAvatar";
import { useAuth } from "@clerk/nextjs";
import { useBadges, updateBadgeNotifs, refreshBadges } from "@/lib/useBadges";

const refreshAfter = (p: Promise<unknown>) => p.then(() => refreshBadges(true)).catch(() => {});

interface Notification {
  id: string;
  type:
    | "follow" | "like" | "comment" | "reply" | "comment_like" | "message_like" | "explore"
    | "repost" | "channel_join" | "channel_join_request" | "channel_live";
  read: boolean;
  created_at: string;
  trade_id: string | null;
  post_id: string | null;
  comment_id?: string | null;
  room?: { name: string | null; slug: string | null } | null;
  actor: {
    handle: string;
    avatar_url: string;
    verified: boolean;
  };
}

function timeAgo(date: string) {
  const s = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export default function NotificationBell() {
  const { isSignedIn } = useAuth();
  const { notifs } = useBadges<Notification>(!!isSignedIn);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const unread = notifs.filter((n) => !n.read).length;

  function handleOpen() {
    setOpen((o) => !o);
    if (!open && unread > 0) {
      void refreshAfter(fetch("/api/notifications", { method: "PATCH" }));
      updateBadgeNotifs<Notification>((n) => n.map((x) => ({ ...x, read: true })));
    }
  }

  function icon(type: string) {
    if (type === "like" || type === "comment_like") return <Heart className="w-3.5 h-3.5 text-pink-400 fill-current" />;
    if (type === "follow") return <UserPlus className="w-3.5 h-3.5 text-[var(--green)]" />;
    if (type === "explore") return <Star className="w-3.5 h-3.5 text-yellow-400 fill-current" />;
    if (type === "reply") return <CornerDownRight className="w-3.5 h-3.5 text-blue-400" />;
    if (type === "channel_join" || type === "channel_join_request") return <DoorOpen className="w-3.5 h-3.5 text-[var(--green)]" />;
    if (type === "channel_live") return <Radio className="w-3.5 h-3.5 text-red-500" />;
    if (type === "repost") return <Repeat2 className="w-3.5 h-3.5 text-[var(--green)]" />;
    return <MessageCircle className="w-3.5 h-3.5 text-blue-400" />;
  }

  function message(n: Notification) {
    if (n.type === "comment_like") return "liked your comment";
    if (n.type === "like" && !n.trade_id && n.post_id) return "liked your post";
    if (n.type === "like") return "liked your trade";
    if (n.type === "follow") return "started following you";
    if (n.type === "explore") return "You're featured on Explore right now";
    if (n.type === "message_like") return "liked your message";
    if (n.type === "channel_live") return `is live in ${n.room?.name ? `“${n.room.name}”` : "a channel"}`;
    if (n.type === "channel_join") return `joined ${n.room?.name ? `“${n.room.name}”` : "your channel"}`;
    if (n.type === "channel_join_request") return `asked to join ${n.room?.name ? `“${n.room.name}”` : "your channel"}`;
    if (n.type === "repost" && !n.trade_id && n.post_id) return "reposted your post";
    if (n.type === "repost") return "reposted your trade";
    if (n.type === "reply") return "replied to you";
    if (n.type === "comment" && !n.trade_id && n.post_id) return "commented on your post";
    return "commented on your trade";
  }

  function href(n: Notification) {
    // Channel notifications go to the channel — join requests straight to
    // Manage, the only place they can be approved.
    if (n.room?.slug && (n.type === "channel_join" || n.type === "channel_join_request" || n.type === "channel_live")) {
      return `/rooms/${n.room.slug}${n.type === "channel_join_request" ? "/manage" : ""}`;
    }
    // Same destinations as the Notifications page: open the trade/post that
    // was liked/commented on, not the person who did it.
    if (n.type === "explore") return "/feed";
    if (n.type === "message_like") return `/messages/${n.actor?.handle}`;
    if (n.trade_id) return `/trade/${n.trade_id}${n.comment_id ? `#comment-${n.comment_id}` : ""}`;
    if (n.post_id) return `/post/${n.post_id}`;
    return `/profile/${n.actor?.handle}`;
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={handleOpen} className="relative p-1.5 text-gray-400 hover:text-white transition-colors">
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-[var(--green)] text-black text-[10px] font-bold rounded-full flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 glass-card rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
            <span className="font-semibold text-white text-sm">Notifications</span>
            {notifs.length > 0 && (
              <button
                onClick={() => { void refreshAfter(fetch("/api/notifications", { method: "PATCH" })); updateBadgeNotifs<Notification>((n) => n.map((x) => ({ ...x, read: true }))); }}
                className="text-xs text-gray-500 hover:text-white transition-colors"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifs.length === 0 ? (
              <p className="text-gray-500 text-sm text-center py-8">No notifications yet</p>
            ) : (
              notifs.map((n) => {
                const isExplore = n.type === "explore";
                return (
                  <Link
                    key={n.id}
                    href={href(n)}
                    onClick={() => setOpen(false)}
                    className={`flex items-start gap-3 px-4 py-3 border-b border-[var(--border)] last:border-0 hover:bg-white/5 transition-colors ${!n.read ? "bg-[var(--green)]/5" : ""}`}
                  >
                    {isExplore ? (
                      <div className="w-8 h-8 rounded-full bg-yellow-400/10 flex items-center justify-center shrink-0">
                        <Star className="w-3.5 h-3.5 text-yellow-400 fill-current" />
                      </div>
                    ) : (
                      <div className="relative shrink-0">
                        <SafeAvatar src={n.actor?.avatar_url} alt={n.actor?.handle ?? ""} initials={n.actor?.handle ?? "?"} className="w-8 h-8 text-xs" />
                        <span className="absolute -bottom-0.5 -right-0.5 bg-[var(--card)] rounded-full p-0.5">
                          {icon(n.type)}
                        </span>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-200">
                        {!isExplore && (
                          <>
                            <span className="font-semibold text-white">@{n.actor?.handle}</span>
                            {n.actor?.verified && <VerifiedBadge className="w-3 h-3 inline ml-1" />}
                            {" "}
                          </>
                        )}
                        {message(n)}
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">{timeAgo(n.created_at)}</p>
                    </div>
                    {!n.read && <div className="w-2 h-2 bg-[var(--green)] rounded-full mt-1.5 shrink-0" />}
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
