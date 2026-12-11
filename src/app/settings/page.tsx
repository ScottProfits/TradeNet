"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useCachedFetch, peekCache, primeCache } from "@/lib/useCachedFetch";
import { useAuth, useClerk } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { CheckCircle, Camera, ShieldCheck, Zap, Trash2, ChevronDown, DollarSign, ChevronRight } from "lucide-react";
import { clsx } from "clsx";
import BackButton from "@/components/ui/BackButton";
import RithmicConnectModal from "@/components/brokers/RithmicConnectModal";
import AlpacaConnectModal from "@/components/brokers/AlpacaConnectModal";
import TradovateConnectModal from "@/components/brokers/TradovateConnectModal";
import { supabase } from "@/lib/supabase";
import AvatarCropModal from "@/components/ui/AvatarCropModal";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import SafeAvatar from "@/components/ui/SafeAvatar";
import CandleLoader from "@/components/ui/CandleLoader";
import LiveStatus from "@/components/ui/LiveStatus";

export default function SettingsPage() {
  const { userId } = useAuth();
  const { signOut } = useClerk();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const cachedMe = peekCache<Record<string, string | null>>("settings:me");
  const [handle, setHandle] = useState(cachedMe?.handle ?? "");
  const [fullName, setFullName] = useState(cachedMe?.full_name ?? "");
  const [bio, setBio] = useState(cachedMe?.bio ?? "");
  const [brokerage, setBrokerage] = useState(cachedMe?.brokerage ?? "");
  const [tradingStyle, setTradingStyle] = useState(cachedMe?.trading_style ?? "");
  const [instagram, setInstagram] = useState(cachedMe?.instagram ?? "");
  const [tiktok, setTiktok] = useState(cachedMe?.tiktok ?? "");
  const [twitter, setTwitter] = useState(cachedMe?.twitter ?? "");
  const [discord, setDiscord] = useState(cachedMe?.discord ?? "");
  const [youtube, setYoutube] = useState(cachedMe?.youtube ?? "");
  const [website, setWebsite] = useState(cachedMe?.website ?? "");
  const [productLinkUrl, setProductLinkUrl] = useState(cachedMe?.product_link_url ?? "");
  const [productLinkLabel, setProductLinkLabel] = useState(cachedMe?.product_link_label ?? "");
  const [payoutsEnabled, setPayoutsEnabled] = useState(false);
  const [product, setProduct] = useState<{ id: string; title: string; description: string | null; price_cents: number | null; delivery_instructions: string | null } | null>(null);
  const [prodTitle, setProdTitle] = useState("");
  const [prodDesc, setProdDesc] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodDelivery, setProdDelivery] = useState("");
  const [prodSaving, setProdSaving] = useState(false);
  const [prodSaved, setProdSaved] = useState(false);
  const [prodError, setProdError] = useState("");
  const [avatarPreview, setAvatarPreview] = useState(cachedMe?.avatar_url ?? "");
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [rithmicModalOpen, setRithmicModalOpen] = useState(false);
  const [tradovateModalOpen, setTradovateModalOpen] = useState(false);
  const [tradovateConnected, setTradovateConnected] = useState(false);
  const [alpacaModalOpen, setAlpacaModalOpen] = useState(false);
  const [alpacaConnected, setAlpacaConnected] = useState(false);
  const [disconnectingAlpaca, setDisconnectingAlpaca] = useState(false);
  const [verifyRequest, setVerifyRequest] = useState<{ status: string; reason: string } | null>(null);
  const [verifyReason, setVerifyReason] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);
  const [loading, setLoading] = useState(!cachedMe);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [dangerZoneOpen, setDangerZoneOpen] = useState(false);
  const [deleteWarnOpen, setDeleteWarnOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);

  // The profile menu's "Delete account" item links here with ?delete=1.
  const dangerZoneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("delete") !== "1") return;
    setDangerZoneOpen(true);
    setTimeout(() => dangerZoneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
  }, []);

  async function handleDeleteAccount() {
    setDeleting(true);
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
      localStorage.removeItem("ryzr_profile_avatar");
      localStorage.removeItem("ryzr_profile_handle");
      await signOut(() => router.push("/"));
    } else {
      setDeleting(false);
    }
  }

  const { data: me } = useCachedFetch<Record<string, string | null>>(
    "settings:me",
    userId ? "/api/profile/me" : null
  );
  // The form starts from the cached profile so it shows instantly, but that
  // copy can be stale (e.g. a bio saved on another device or before a
  // reload). Fresh data from the server replaces it — unless the user has
  // already started typing, so a background refresh never wipes their edits.
  const touchedRef = useRef(false);
  useEffect(() => {
    if (!me || touchedRef.current) return;
    setHandle(me.handle ?? "");
    setFullName(me.full_name ?? "");
    setBio(me.bio ?? "");
    setBrokerage(me.brokerage ?? "");
    setTradingStyle(me.trading_style ?? "");
    setAvatarPreview(me.avatar_url ?? "");
    setInstagram(me.instagram ?? "");
    setTiktok(me.tiktok ?? "");
    setTwitter(me.twitter ?? "");
    setDiscord(me.discord ?? "");
    setYoutube(me.youtube ?? "");
    setWebsite(me.website ?? "");
    setProductLinkUrl(me.product_link_url ?? "");
    setProductLinkLabel(me.product_link_label ?? "");
    setLoading(false);
  }, [me]);

  useEffect(() => {
    if (!userId) return;
    fetch("/api/verify-request").then((r) => r.ok ? r.json() : null).then((d) => {
      if (d) { setVerifyRequest(d); setVerifyReason(d.reason ?? ""); }
    });
    fetch("/api/brokers/alpaca").then((r) => r.ok ? r.json() : null).then((d) => {
      if (d) setAlpacaConnected(!!d.connected);
    });
    fetch("/api/brokers/tradovate").then((r) => r.ok ? r.json() : null).then((d) => {
      if (d) setTradovateConnected(!!d.connected && !d.needsReconnect);
    });
    fetch("/api/creator/onboard").then((r) => r.ok ? r.json() : null).then((d) => {
      if (d) setPayoutsEnabled(!!d.payoutsEnabled);
    });
    fetch("/api/products").then((r) => r.ok ? r.json() : null).then((d) => {
      if (d) {
        setProduct(d);
        setProdTitle(d.title ?? "");
        setProdDesc(d.description ?? "");
        setProdPrice(d.price_cents ? (d.price_cents / 100).toString() : "");
        setProdDelivery(d.delivery_instructions ?? "");
      }
    });
  }, [userId]);

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    setProdError("");
    setProdSaving(true);
    setProdSaved(false);
    const res = await fetch("/api/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: prodTitle,
        description: prodDesc,
        priceCents: prodPrice ? Math.round(parseFloat(prodPrice) * 100) : 0,
        deliveryInstructions: prodDelivery,
      }),
    });
    if (res.ok) {
      setProduct(await res.json());
      setProdSaved(true);
      setTimeout(() => setProdSaved(false), 3000);
    } else {
      setProdError(await res.text());
    }
    setProdSaving(false);
  }

  function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCropSrc(url);
    e.target.value = "";
  }

  async function handleCropSave(blob: Blob) {
    if (!userId) return;
    setCropSrc(null);
    setUploadingAvatar(true);
    setError("");

    const path = `avatars/${userId}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from("trade-images")
      .upload(path, blob, { contentType: "image/jpeg", upsert: true });

    if (uploadError) {
      setError("Photo upload failed: " + uploadError.message);
      setUploadingAvatar(false);
      return;
    }

    const { data } = supabase.storage.from("trade-images").getPublicUrl(path);
    const url = data.publicUrl + `?t=${Date.now()}`;
    await fetch("/api/profile/avatar", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ avatar_url: url }),
    });
    setAvatarPreview(url);
    setUploadingAvatar(false);
  }

  async function handleDisconnectAlpaca() {
    setDisconnectingAlpaca(true);
    await fetch("/api/brokers/alpaca", { method: "DELETE" });
    setAlpacaConnected(false);
    setDisconnectingAlpaca(false);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    setSaved(false);

    const res = await fetch("/api/profile/update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle, full_name: fullName, bio, brokerage, trading_style: tradingStyle, instagram, tiktok, discord, youtube, website, twitter, product_link_url: productLinkUrl, product_link_label: productLinkLabel }),
    });

    if (res.ok) {
      // Keep the cached copy in step, so reopening Edit Profile shows what
      // was just saved rather than the old values.
      primeCache("settings:me", {
        ...(peekCache<Record<string, string | null>>("settings:me") ?? {}),
        handle, full_name: fullName, bio, brokerage, trading_style: tradingStyle,
        instagram, tiktok, discord, youtube, website, twitter,
        product_link_url: productLinkUrl, product_link_label: productLinkLabel,
      });
      touchedRef.current = false;
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      setError(await res.text());
    }
    setSaving(false);
  }

  if (loading && !me) {
    return (
      <div className="max-w-xl mx-auto pt-20 text-center">
        <div className="flex justify-center py-6"><CandleLoader size={28} /></div>
      </div>
    );
  }

  const initials = handle.slice(0, 2).toUpperCase() || "?";

  const isNewUser = handle.startsWith("user_");

  return (
    <div className="max-w-xl mx-auto space-y-6">
      {!isNewUser && <BackButton iconOnly className="text-gray-400 hover:text-white transition-colors -mb-3" fallbackHref="/feed" />}
      {isNewUser && (
        <div className="bg-[var(--green)]/10 border border-[var(--green)]/30 rounded-xl px-4 py-3">
          <p className="text-green-400 text-sm font-semibold">Welcome to Ryzr! 👋</p>
          <p className="text-gray-400 text-sm mt-0.5">Set your handle and display name to complete your profile.</p>
        </div>
      )}
      <h1 className="text-2xl font-bold text-white">{isNewUser ? "Complete Your Profile" : "Profile Settings"}</h1>

      <div className="feed-card rounded-2xl p-6 space-y-6">

        {/* Avatar upload */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <SafeAvatar src={avatarPreview} alt="Profile" initials={initials} className="w-24 h-24 text-3xl border-2 border-[var(--green)]" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute bottom-0 right-0 w-8 h-8 bg-[var(--green)] rounded-full flex items-center justify-center hover:bg-[var(--green)]/90 transition-colors shadow-lg"
            >
              <Camera className="w-4 h-4 text-black" />
            </button>
          </div>
          <p className="text-xs text-gray-500">
            {uploadingAvatar ? "Uploading..." : "Tap the camera to change your photo"}
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFilePick}
          />
        </div>

        <form onSubmit={handleSave} onInput={() => { touchedRef.current = true; }} className="space-y-4">
          <div>
            <label className="text-sm text-gray-400 mb-1 block">Handle</label>
            <div className="flex items-center field-input rounded-lg overflow-hidden focus-within:border-[var(--green)]">
              <span className="pl-3 text-gray-500 text-sm">@</span>
              <input
                value={handle}
                onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                placeholder="yourhandle"
                maxLength={30}
                required
                className="flex-1 bg-transparent px-2 py-2.5 text-white text-sm focus:outline-none"
              />
            </div>
            <p className="text-xs text-gray-600 mt-1">Letters, numbers, underscores only</p>
          </div>

          <div>
            <label className="text-sm text-gray-400 mb-1 block">Display name</label>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your Name"
              maxLength={50}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
            />
          </div>

          <div>
            <label className="text-sm text-gray-400 mb-1 block">Trading Style</label>
            <select
              value={tradingStyle}
              onChange={(e) => setTradingStyle(e.target.value)}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[var(--green)]"
            >
              <option value="">Select your trading style</option>
              <option value="Day Trader">Day Trader</option>
              <option value="Swing Trader">Swing Trader</option>
              <option value="Scalper">Scalper</option>
              <option value="Position Trader">Position Trader</option>
              <option value="Options Trader">Options Trader</option>
              <option value="Investor">Investor</option>
            </select>
          </div>

          <div>
            <label className="text-sm text-gray-400 mb-1 block">Brokerage</label>
            <select
              value={brokerage}
              onChange={(e) => setBrokerage(e.target.value)}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm focus:outline-none focus:border-[var(--green)]"
            >
              <option value="">Select your brokerage</option>
              <option>TD Ameritrade</option>
              <option>Interactive Brokers</option>
              <option>Webull</option>
              <option>Robinhood</option>
              <option>E*TRADE</option>
              <option>Charles Schwab</option>
              <option>Fidelity</option>
              <option>Tastytrade</option>
              <option>TradeStation</option>
              <option>NinjaTrader</option>
              <option>Tradovate</option>
              <option>Rithmic</option>
              <option>Other</option>
            </select>
          </div>

          <div>
            <label className="text-sm text-gray-400 mb-1 block">Bio</label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell traders about your style..."
              maxLength={160}
              rows={3}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)] resize-none"
            />
            <p className="text-xs text-gray-600 mt-1">{bio.length}/160</p>
          </div>

          {/* Social Links */}
          <div className="space-y-3 pt-2">
            <p className="text-sm font-semibold text-white">Social Links</p>
            {[
              { label: "Instagram", icon: "📸", value: instagram, set: setInstagram, placeholder: "instagram.com/yourhandle" },
              { label: "TikTok", icon: "🎵", value: tiktok, set: setTiktok, placeholder: "tiktok.com/@yourhandle" },
              { label: "X / Twitter", icon: "𝕏", value: twitter, set: setTwitter, placeholder: "x.com/yourhandle" },
              { label: "Discord", icon: "🎮", value: discord, set: setDiscord, placeholder: "discord.gg/yourserver" },
              { label: "YouTube", icon: "▶️", value: youtube, set: setYoutube, placeholder: "youtube.com/@yourchannel" },
              { label: "Website", icon: "🌐", value: website, set: setWebsite, placeholder: "yoursite.com" },
            ].map((s) => (
              <div key={s.label} className="flex items-center gap-2">
                <span className="text-lg w-7 shrink-0">{s.icon}</span>
                <div className="flex-1">
                  <input
                    value={s.value}
                    onChange={(e) => s.set(e.target.value)}
                    placeholder={s.placeholder}
                    className="w-full field-input rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Product link — a dedicated, prominent button on your profile,
              separate from the generic Website field, for something you're
              selling (a paid indicator, a course, etc). */}
          <div className="web-only space-y-3 pt-2">
            <p className="text-sm font-semibold text-white">Product link (optional)</p>
            <p className="text-xs text-gray-500">
              Shows as its own button on your profile — separate from Website. Point
              it at your Ryzr product above, or any external link (your own
              checkout page, a download, etc).
            </p>
            {product?.id && product.price_cents && (
              <button
                type="button"
                onClick={() => {
                  setProductLinkUrl(`ryzr.app/products/${product.id}`);
                  setProductLinkLabel((l) => l || `Get ${product.title}`);
                }}
                className="text-xs text-[var(--green)] underline"
              >
                Use my Ryzr product link
              </button>
            )}
            <input
              value={productLinkLabel}
              onChange={(e) => setProductLinkLabel(e.target.value)}
              placeholder="Button text, e.g. Get My Indicator"
              maxLength={40}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
            />
            <input
              value={productLinkUrl}
              onChange={(e) => setProductLinkUrl(e.target.value)}
              placeholder="ryzr.app/indicator"
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
            />
          </div>

          {error && <p className="text-[var(--red)] text-sm">{error}</p>}

          {saved && (
            <div className="flex items-center gap-2 text-[var(--green)] text-sm">
              <CheckCircle className="w-4 h-4" />
              Profile saved!
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 bg-[var(--green)] text-black font-bold rounded-lg hover:bg-[var(--green)]/90 transition-colors disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
            <button
              type="button"
              onClick={() => router.push(`/profile/${handle}`)}
              className="px-4 py-2.5 border border-[var(--border)] text-gray-400 rounded-lg hover:text-white transition-colors text-sm"
            >
              View Profile
            </button>
          </div>
        </form>
      </div>

      {/* Verification request */}
      <div className="feed-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <VerifiedBadge className="w-5 h-5" />
          <h2 className="font-bold text-white">Request Verification</h2>
        </div>
        <p className="text-sm text-gray-400">
          Verified traders receive the bullish candle badge next to their name. Tell us who you are and why you should be verified.
        </p>

        {verifyRequest?.status === "pending" && (
          <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-4 py-3">
            <p className="text-yellow-400 text-sm font-medium">Request pending review</p>
            <p className="text-gray-400 text-xs mt-1">We'll notify you once reviewed.</p>
          </div>
        )}

        {verifyRequest?.status === "approved" && (
          <div className="bg-[var(--green)]/10 border border-[var(--green)]/30 rounded-lg px-4 py-3 flex items-center gap-2">
            <VerifiedBadge className="w-4 h-4" />
            <p className="text-[var(--green)] text-sm font-medium">You are verified!</p>
          </div>
        )}

        {verifyRequest?.status === "rejected" && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3">
            <p className="text-red-400 text-sm font-medium">Request not approved</p>
            <p className="text-gray-400 text-xs mt-1">You can submit a new request below.</p>
          </div>
        )}

        {verifyRequest?.status !== "pending" && verifyRequest?.status !== "approved" && (
          <div className="space-y-3">
            <textarea
              value={verifyReason}
              onChange={(e) => setVerifyReason(e.target.value)}
              placeholder="Tell us about yourself — social media following, trading experience, why you'd be a good fit for verification..."
              rows={4}
              maxLength={500}
              className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)] resize-none"
            />
            <button
              onClick={async () => {
                if (!verifyReason.trim()) return;
                setSendingRequest(true);
                await fetch("/api/verify-request", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ reason: verifyReason }),
                });
                setVerifyRequest({ status: "pending", reason: verifyReason });
                setSendingRequest(false);
              }}
              disabled={sendingRequest || !verifyReason.trim()}
              className="w-full py-2.5 border border-[var(--green)]/40 text-[var(--green)] font-medium rounded-lg hover:bg-[var(--green)]/10 transition-colors disabled:opacity-50 text-sm"
            >
              {sendingRequest ? "Submitting..." : "Submit Request"}
            </button>
          </div>
        )}
      </div>

      {/* Creator earnings */}
      <Link
        href="/settings/earnings"
        className="web-only feed-card rounded-2xl p-6 flex items-center justify-between gap-3 hover:border-[var(--green)]/40 transition-colors"
      >
        <div className="flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-[var(--green)]" />
          <div>
            <h2 className="font-bold text-white">Creator earnings</h2>
            <p className="text-xs text-gray-500">Connect payouts, view balance, manage your bank account.</p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-gray-600 shrink-0" />
      </Link>

      {/* Sell a product — self-serve pricing, same destination-charge/Connect
          pattern as paid channels. Shows on your profile as a dedicated
          button once priced. */}
      <div className="web-only feed-card rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-bold text-white">Sell a product</h2>
          <p className="text-xs text-gray-500 mt-1">
            One paid product or service, billed monthly through Ryzr. Shows as a
            button on your profile once priced.
          </p>
        </div>

        {!payoutsEnabled && (
          <p className="text-xs text-yellow-500">
            Connect payouts under Creator earnings above before you can charge for it —
            you can still fill this in and save it as a draft.
          </p>
        )}

        <form onSubmit={saveProduct} className="space-y-3">
          <input
            value={prodTitle}
            onChange={(e) => setProdTitle(e.target.value)}
            placeholder="Title, e.g. HTF Swings Indicator"
            className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
          />
          <textarea
            value={prodDesc}
            onChange={(e) => setProdDesc(e.target.value)}
            placeholder="Short description buyers will see"
            rows={2}
            className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)] resize-none"
          />
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">$</span>
            <input
              value={prodPrice}
              onChange={(e) => setProdPrice(e.target.value)}
              placeholder="19.99"
              inputMode="decimal"
              className="flex-1 field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)]"
            />
            <span className="text-sm text-gray-500">/month</span>
          </div>
          <textarea
            value={prodDelivery}
            onChange={(e) => setProdDelivery(e.target.value)}
            placeholder="What a buyer sees right after paying — a link, instructions to DM you their username, etc."
            rows={2}
            className="w-full field-input rounded-lg px-3 py-2.5 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--green)] resize-none"
          />

          {prodError && <p className="text-[var(--red)] text-sm">{prodError}</p>}
          {prodSaved && (
            <div className="flex items-center gap-2 text-[var(--green)] text-sm">
              <CheckCircle className="w-4 h-4" /> Saved!
            </div>
          )}

          <button
            type="submit"
            disabled={prodSaving || !prodTitle.trim()}
            className="w-full py-2.5 rounded-xl bg-white/5 text-white font-semibold disabled:opacity-50"
          >
            {prodSaving ? "Saving…" : "Save product"}
          </button>

          {product?.id && product.price_cents ? (
            <p className="text-xs text-gray-500 text-center">
              Live at <Link href={`/products/${product.id}`} className="text-[var(--green)]">ryzr.app/products/{product.id}</Link> —
              set this as your Product link below to feature it on your profile.
            </p>
          ) : null}
        </form>
      </div>

      {/* Broker Connections */}
      <div className="feed-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[var(--green)]" />
          <h2 className="font-bold text-white">Broker Connections</h2>
        </div>
        <p className="text-sm text-gray-400">
          Connect your broker to auto-import your trade history. Imported trades show a verified badge on your profile.
        </p>
        <div
          className="rounded-xl p-4 flex items-center justify-between"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(0,200,150,0.1)", border: "1px solid rgba(0,200,150,0.2)" }}>
              <Zap className="w-4 h-4 text-[#00C896]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Rithmic</p>
              <p className="text-[11px] text-gray-500">Futures — verified fills</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5">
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
            <img src="/brokers/rithmic-logo-white.png" alt="Trading Platform by Rithmic" className="h-3 opacity-25" />
            <img src="/brokers/omne-logo-white.png" alt="Powered by OMNE" className="h-3 opacity-25" />
          </div>
        </div>

        {/* Required Rithmic/OMNE trademark & copyright notices — exact text provided by Rithmic support.
            Only the R | Protocol API notice is included (not R | API+) since that's the actual API
            this app talks to (raw websocket + templates, per src/lib/rithmic/client.ts) - four notices
            total, matching Rithmic's guidance for an app using only one of their APIs. */}
        <div className="text-[10px] text-gray-600 leading-relaxed pt-1 border-t border-[var(--border)] mt-2">
          <p>The R | Protocol API™ software is Copyright © 2026 by Rithmic, LLC. All rights reserved.</p>
          <p>Trading Platform by Rithmic™ is a trademark of Rithmic, LLC. All rights reserved.</p>
          <p>The OMNE™ software is Copyright © 2026 by Omnesys, LLC and Omnesys Technologies, Inc. All rights reserved.</p>
          <p>Powered by OMNE™ is a trademark of Omnesys, LLC and Omnesys Technologies, Inc. All rights reserved.</p>
        </div>

        <div
          className="rounded-xl p-4 flex items-center justify-between"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(0,200,150,0.1)", border: "1px solid rgba(0,200,150,0.2)" }}>
              <ShieldCheck className="w-4 h-4 text-[#00C896]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Alpaca</p>
              <p className="text-[11px] text-gray-500">Stocks — verify trade P&amp;L</p>
            </div>
          </div>
          {alpacaConnected ? (
            <button
              onClick={handleDisconnectAlpaca}
              disabled={disconnectingAlpaca}
              className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg transition-all disabled:opacity-40"
              style={{
                background: "rgba(255,77,77,0.1)",
                border: "1px solid rgba(255,77,77,0.3)",
                color: "var(--red)",
              }}
            >
              {disconnectingAlpaca ? "..." : "Disconnect"}
            </button>
          ) : (
            <button
              onClick={() => setAlpacaModalOpen(true)}
              className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg transition-all"
              style={{
                background: "rgba(0,200,150,0.12)",
                border: "1px solid rgba(0,200,150,0.3)",
                color: "#00C896",
              }}
            >
              Connect
            </button>
          )}
        </div>

        <div
          className="rounded-xl p-4 flex items-center justify-between"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(0,200,150,0.1)", border: "1px solid rgba(0,200,150,0.2)" }}>
              <Zap className="w-4 h-4 text-[#00C896]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Tradovate</p>
              <p className="text-[11px] text-gray-500">Futures — verified fills</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <button
              onClick={() => setTradovateModalOpen(true)}
              className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg transition-all"
              style={{
                background: "rgba(0,200,150,0.12)",
                border: "1px solid rgba(0,200,150,0.3)",
                color: "#00C896",
              }}
            >
              {tradovateConnected ? "Reconnect" : "Connect"}
            </button>
            {tradovateConnected && (
              <span className="flex items-center gap-1 text-[10px] text-[#00C896]">
                <CheckCircle className="w-3 h-3" />
                Connected
              </span>
            )}
          </div>
        </div>

        <div
          className="rounded-xl p-4 flex items-center justify-between"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(0,200,150,0.1)", border: "1px solid rgba(0,200,150,0.2)" }}>
              <Zap className="w-4 h-4 text-[#00C896]" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white">NinjaTrader</p>
              <p className="text-[11px] text-gray-500">Futures — verified fills</p>
            </div>
          </div>
          <button
            disabled
            className="text-[10px] tracking-[0.12em] font-semibold uppercase px-3 py-1.5 rounded-lg transition-all opacity-50 cursor-not-allowed"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.1)",
              color: "rgba(255,255,255,0.4)",
            }}
          >
            Coming soon
          </button>
        </div>
      </div>

      {rithmicModalOpen && (
        <RithmicConnectModal onClose={() => setRithmicModalOpen(false)} />
      )}
      {alpacaModalOpen && (
        <AlpacaConnectModal onClose={() => setAlpacaModalOpen(false)} onSuccess={() => setAlpacaConnected(true)} />
      )}
      {tradovateModalOpen && (
        <TradovateConnectModal onClose={() => setTradovateModalOpen(false)} onSuccess={() => setTradovateConnected(true)} />
      )}

      {/* Danger Zone */}
      <div ref={dangerZoneRef} className="feed-card feed-card-loss rounded-2xl p-6" style={{ borderColor: "rgba(255,77,77,0.25)" }}>
        <button
          onClick={() => setDangerZoneOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2">
            <Trash2 className="w-5 h-5 text-[var(--red)]" />
            <h2 className="font-bold text-white">Delete Account</h2>
          </div>
          <ChevronDown className={clsx("w-4 h-4 text-gray-500 transition-transform", dangerZoneOpen && "rotate-180")} />
        </button>
        {dangerZoneOpen && (
          <div className="space-y-4 pt-4">
            <p className="text-sm text-gray-400">
              Permanently delete your account, including your trades, posts, messages, and profile. This can&apos;t be undone.
            </p>
            <button
              onClick={() => setDeleteWarnOpen(true)}
              className="text-[10px] tracking-[0.12em] font-semibold uppercase px-4 py-2 rounded-lg transition-all"
              style={{ background: "rgba(255,77,77,0.1)", border: "1px solid rgba(255,77,77,0.3)", color: "var(--red)" }}
            >
              Delete Account
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-center gap-4 pt-2 pb-4">
        <a href="/privacy" className="text-xs text-gray-600 hover:text-gray-400 transition-colors">Privacy Policy</a>
        <span className="text-gray-700">·</span>
        <a href="/terms" className="text-xs text-gray-600 hover:text-gray-400 transition-colors">Terms of Service</a>
      </div>
      <LiveStatus />

      {cropSrc && (
        <AvatarCropModal
          imageSrc={cropSrc}
          onSave={handleCropSave}
          onClose={() => setCropSrc(null)}
        />
      )}

      {deleteWarnOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={() => setDeleteWarnOpen(false)}>
          <div className="feed-card rounded-2xl w-full max-w-sm p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="bg-[var(--red)]/10 border border-[var(--red)]/30 rounded-xl p-2.5">
                <Trash2 className="w-5 h-5 text-[var(--red)]" />
              </div>
              <p className="font-bold text-white text-sm">Are you sure you want to delete your account?</p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteWarnOpen(false)}
                className="flex-1 bg-white/5 border border-[var(--border)] text-gray-400 font-semibold py-2.5 rounded-xl hover:bg-white/10 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { setDeleteWarnOpen(false); setDeleteConfirmOpen(true); }}
                className="flex-1 bg-[var(--red)]/10 border border-[var(--red)]/30 text-[var(--red)] font-semibold py-2.5 rounded-xl hover:bg-[var(--red)]/20 transition-colors"
              >
                Yes, continue
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={() => !deleting && setDeleteConfirmOpen(false)}>
          <div className="feed-card rounded-2xl w-full max-w-sm p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3">
              <div className="bg-[var(--red)]/10 border border-[var(--red)]/30 rounded-xl p-2.5">
                <Trash2 className="w-5 h-5 text-[var(--red)]" />
              </div>
              <div>
                <p className="font-bold text-white text-sm">Delete your account?</p>
                <p className="text-xs text-gray-500">This permanently erases everything. It can&apos;t be undone.</p>
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">Type DELETE to confirm</label>
              <input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full field-input rounded-lg px-3 py-2 text-white text-sm placeholder-gray-600 focus:outline-none focus:border-[var(--red)]"
              />
            </div>
            <div className="flex gap-3">
              <button
                disabled={deleting}
                onClick={() => setDeleteConfirmOpen(false)}
                className="flex-1 bg-white/5 border border-[var(--border)] text-gray-400 font-semibold py-2.5 rounded-xl hover:bg-white/10 transition-colors disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                disabled={deleteConfirmText !== "DELETE" || deleting}
                onClick={handleDeleteAccount}
                className="flex-1 bg-[var(--red)]/10 border border-[var(--red)]/30 text-[var(--red)] font-semibold py-2.5 rounded-xl hover:bg-[var(--red)]/20 transition-colors disabled:opacity-40"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
