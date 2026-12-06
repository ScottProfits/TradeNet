"use client";
import { Suspense } from "react";
import RyzrLogo from "@/components/ui/RyzrLogo";
import { useSearchParams } from "next/navigation";
import { SignIn } from "@clerk/nextjs";

// Signing in lands on the feed. The only exception is pages that deliberately
// send people to sign-in and expect them back (joining a room, buying a
// product, the indicator, a shared trade) — any other stale redirect_url, like
// a profile tab left open after the session expired, is ignored.
const RETURN_TO = /^\/(rooms|products|indicator|trade)(\/|$)/;

function afterSignInUrl(redirectUrl: string | null): string {
  if (!redirectUrl || typeof window === "undefined") return "/feed";
  try {
    const url = new URL(redirectUrl, window.location.origin);
    if (url.origin === window.location.origin && RETURN_TO.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch {}
  return "/feed";
}

function SignInForm() {
  const params = useSearchParams();
  return <SignIn forceRedirectUrl={afterSignInUrl(params.get("redirect_url"))} />;
}


const HIGHLIGHTS = [
  { emoji: "🏆", text: "Ranked by real returns, not followers" },
  { emoji: "✅", text: "Verified P&L — no fake screenshots" },
  { emoji: "📈", text: "Live feed of trades happening right now" },
  { emoji: "🤝", text: "Network with traders who match your style" },
  { emoji: "🎯", text: "Earn badges based on your performance" },
  { emoji: "📓", text: "Private journal attached to every trade" },
];

export default function SignInPage() {
  return (
    <div className="min-h-screen bg-brand-dark flex flex-col lg:flex-row">

      {/* LEFT — desktop only */}
      <div className="relative hidden lg:flex flex-col justify-between w-1/2 p-12 overflow-hidden border-r border-white/5">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-green/5 via-transparent to-transparent" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(34,197,94,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(34,197,94,0.03)_1px,transparent_1px)] bg-[size:40px_40px]" />

        <div className="relative z-10 space-y-12">
          <div className="flex items-center gap-2.5">
            <RyzrLogo className="w-8 h-8" />
            <span className="text-2xl font-black text-white tracking-tight">Ryzr</span>
          </div>
          <div className="space-y-4">
            <h1 className="text-5xl font-extrabold text-white leading-tight tracking-tight">
              Welcome<br />
              <span className="text-brand-green">back.</span>
            </h1>
            <p className="text-gray-400 text-lg max-w-sm leading-relaxed">
              Your track record is waiting. Check the leaderboard, post your latest trade, see who&apos;s been copying you.
            </p>
          </div>
          <div className="space-y-3">
            {HIGHLIGHTS.map((h) => (
              <div key={h.text} className="flex items-center gap-3">
                <span className="text-xl w-8 shrink-0">{h.emoji}</span>
                <span className="text-sm text-gray-300">{h.text}</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* RIGHT — form */}
      <div className="flex flex-col justify-center items-center w-full lg:w-1/2 min-h-screen px-6 py-12">
        <div className="flex items-center gap-2 mb-8 lg:hidden">
          <RyzrLogo className="w-7 h-7" />
          <span className="text-2xl font-black text-white">Ryzr</span>
        </div>
        <div className="w-full max-w-md">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-white">Sign in to Ryzr</h2>
            <p className="text-gray-500 text-sm mt-1">Your leaderboard rank is waiting.</p>
          </div>
          <Suspense fallback={null}>
            <SignInForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
