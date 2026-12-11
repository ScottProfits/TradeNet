"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { avatarSrc } from "@/lib/avatarSrc";
import { createPortal } from "react-dom";
import { Radio, X, Volume2, VolumeX, Maximize2, Play, Pause, Mic, MicOff, Eye } from "lucide-react";
import { startBroadcast, watchStream, localDay, type Broadcast } from "@/lib/streamClient";
import { VOICE_PLAYBACK_EVENT } from "@/lib/voice";
import Link from "next/link";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import CandleLoader from "@/components/ui/CandleLoader";

interface Viewer {
  id: string;
  handle: string | null;
  avatarUrl: string | null;
  verified: boolean;
}

interface LiveStatus {
  live: boolean;
  streamId?: string;
  title?: string | null;
  isBroadcaster?: boolean;
  broadcaster?: { handle: string; avatar_url: string; verified: boolean } | null;
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

export default function ChannelLive({
  channelId,
  canBroadcast,
}: {
  channelId: string;
  canBroadcast: boolean;
}) {
  const [status, setStatus] = useState<LiveStatus>({ live: false });
  const [starting, setStarting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [muted, setMuted] = useState(true);
  const [showUnmutePrompt, setShowUnmutePrompt] = useState(false);
  const [viewerCount, setViewerCount] = useState(0);
  const [viewers, setViewers] = useState<Viewer[] | null>(null); // null = list unavailable
  const [showViewers, setShowViewers] = useState(false);
  const [paused, setPaused] = useState(false); // reflects a deliberate user pause
  const [controlsShown, setControlsShown] = useState(false); // tap toggles the control overlay
  const [expanded, setExpanded] = useState(false);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fsRef = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState(false); // broadcaster's own feed peek
  const [micOn, setMicOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Owners/mods on a phone can't start a stream (screen sharing isn't
  // available in the iOS app) — tell them where to do it, once, dismissibly.
  const [hintDismissed, setHintDismissed] = useState(true);
  useEffect(() => {
    try { setHintDismissed(localStorage.getItem("ryzr_golive_hint") === "1"); } catch { setHintDismissed(false); }
  }, []);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const broadcastRef = useRef<Broadcast | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const viewerPcRef = useRef<RTCPeerConnection | null>(null);
  const viewerStreamRef = useRef<MediaStream | null>(null);
  const watchingIdRef = useRef<string | null>(null);
  const userPausedRef = useRef(false);

  // While a voice note plays on this page: a broadcaster sending screen/system
  // audio pauses that track so the note doesn't go out on the stream (a mic
  // track is left alone; echo cancellation handles speaker bleed), and a
  // viewer's stream is ducked so the note can be heard over it.
  useEffect(() => {
    const onVoice = (e: Event) => {
      const playing = (e as CustomEvent<boolean>).detail;
      const b = broadcastRef.current;
      if (b) {
        b.stream.getAudioTracks().forEach((t) => {
          if (t !== micTrackRef.current) t.enabled = !playing;
        });
        return;
      }
      if (videoRef.current) videoRef.current.volume = playing ? 0.15 : 1;
    };
    window.addEventListener(VOICE_PLAYBACK_EVENT, onVoice);
    return () => window.removeEventListener(VOICE_PLAYBACK_EVENT, onVoice);
  }, []);

  const isDesktop = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
  const iAmLive = !!broadcastRef.current;
  const showPlayer = iAmLive || (status.live && !status.isBroadcaster);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`/api/channels/${channelId}/stream`);
      if (!r.ok) return;
      setStatus(await r.json());
    } catch {}
  }, [channelId]);

  // Single persistent instance — reset everything whenever the topic changes,
  // and hard-teardown on unmount (also end the broadcast, don't orphan it).
  useEffect(() => {
    setStatus({ live: false });
    setSecondsLeft(null);
    setShowUnmutePrompt(false);
    setViewerCount(0);
    setViewers(null);
    setShowViewers(false);
    setErr(null);
    setExpanded(false);
    return () => {
      if (broadcastRef.current) {
        broadcastRef.current.stop();
        fetch(`/api/channels/${channelId}/stream`, { method: "DELETE", keepalive: true }).catch(() => {});
      }
      broadcastRef.current = null;
      micTrackRef.current?.stop();
      micTrackRef.current = null;
      viewerPcRef.current?.close();
      viewerPcRef.current = null;
      watchingIdRef.current = null;
    };
  }, [channelId]);

  // Tab close / navigate away while broadcasting → end the stream server-side.
  useEffect(() => {
    const end = () => {
      if (!broadcastRef.current) return;
      broadcastRef.current.stop();
      fetch(`/api/channels/${channelId}/stream`, { method: "DELETE", keepalive: true }).catch(() => {});
    };
    window.addEventListener("pagehide", end);
    window.addEventListener("beforeunload", end);
    return () => {
      window.removeEventListener("pagehide", end);
      window.removeEventListener("beforeunload", end);
    };
  }, [channelId]);

  useEffect(() => {
    poll();
    const t = setInterval(() => {
      if (document.hidden && !broadcastRef.current) return;
      void poll();
    }, status.live ? 5000 : 10000);
    return () => clearInterval(t);
  }, [poll, status.live]);

  // Broadcaster heartbeat.
  useEffect(() => {
    if (!broadcastRef.current) return;
    const beat = async () => {
      try {
        const r = await fetch(`/api/channels/${channelId}/stream/heartbeat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ day: localDay() }),
        });
        if (r.status === 404 && broadcastRef.current) {
          // The server already closed this stream — don't keep "broadcasting"
          // to nobody; tell the broadcaster.
          await endBroadcast();
          setErr("Your stream was disconnected. Tap Go live to start again.");
          return;
        }
        const j = await r.json();
        if (j.ended) endBroadcast(true);
        else {
          if (typeof j.secondsLeft === "number") setSecondsLeft(j.secondsLeft);
          if (typeof j.viewerCount === "number") setViewerCount(j.viewerCount);
          setViewers(Array.isArray(j.viewers) ? j.viewers : null);
        }
      } catch {}
    };
    beat();
    // The broadcaster's tab is usually in the background (they're watching
    // their trading platform), where browsers throttle/freeze page timers.
    // A worker's timer keeps ticking, so drive the heartbeat from one.
    let worker: Worker | null = null;
    let t: ReturnType<typeof setInterval> | null = null;
    try {
      const src = "setInterval(() => postMessage(0), 15000);";
      const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
      worker.onmessage = () => beat();
    } catch {
      t = setInterval(beat, 15000);
    }
    // Catch up immediately when the tab comes back to the front.
    const onVisible = () => { if (document.visibilityState === "visible") beat(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      worker?.terminate();
      if (t) clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status.isBroadcaster, channelId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Viewer: attach the remote stream when one goes live.
  useEffect(() => {
    if (status.isBroadcaster || broadcastRef.current) return;
    if (status.live && status.streamId && watchingIdRef.current !== status.streamId) {
      const streamId = status.streamId;
      watchingIdRef.current = streamId;
      userPausedRef.current = false;
      setErr(null);
      watchStream(streamId)
        .then(({ pc, stream }) => {
          viewerPcRef.current = pc;
          viewerStreamRef.current = stream;
          const v = videoRef.current;
          if (v) {
            v.srcObject = stream;
            // Try unmuted first — browsers allow autoplay-with-sound once a
            // site has enough engagement, so this sometimes just works. If
            // it's blocked, fall back to muted and prompt the viewer to tap.
            v.muted = false;
            setMuted(false);
            v.play()
              .catch(() => {
                v.muted = true;
                setMuted(true);
                setShowUnmutePrompt(true);
                const tryPlay = (n = 0) => v.play().catch(() => { if (n < 5) setTimeout(() => tryPlay(n + 1), 200); });
                tryPlay();
              });
          }
        })
        .catch(() => {
          watchingIdRef.current = null;
          setErr("Couldn't connect to the stream.");
        });
    }
    if (!status.live && watchingIdRef.current) {
      fetch(`/api/stream/${watchingIdRef.current}/watch`, { method: "DELETE", keepalive: true }).catch(() => {});
      viewerPcRef.current?.close();
      viewerPcRef.current = null;
      watchingIdRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    }
  }, [status.live, status.streamId, status.isBroadcaster]);

  // Leave cleanly on unmount / channel switch / tab close, so the viewer
  // count doesn't drift upward from people who just closed the tab.
  useEffect(() => {
    const leave = () => {
      if (watchingIdRef.current) {
        fetch(`/api/stream/${watchingIdRef.current}/watch`, { method: "DELETE", keepalive: true }).catch(() => {});
      }
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", leave);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("beforeunload", leave);
    };
  }, [channelId]);

  // Attach the broadcaster's own stream once the (collapsible) preview video
  // is in the DOM.
  useEffect(() => {
    const v = videoRef.current;
    const b = broadcastRef.current;
    if (v && b && v.srcObject !== b.stream) {
      v.srcObject = b.stream;
      v.muted = true;
      v.play().catch(() => {});
    }
  });

  // Lock the page behind the fullscreen overlay.
  useEffect(() => {
    if (!expanded) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [expanded]);

  // Toggling the CSS overlay re-parents the <video> in the DOM, which drops
  // its srcObject — reattach the live stream and keep it playing.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const s = viewerStreamRef.current ?? broadcastRef.current?.stream ?? null;
    if (s && v.srcObject !== s) {
      v.srcObject = s;
      v.muted = iAmLive ? true : muted;
      v.play().catch(() => {});
    }
  }, [expanded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Its own gesture — acquire the mic BEFORE "Go live" so getDisplayMedia
  // can be the first call in the go-live click (Safari requirement).
  async function toggleMic() {
    setErr(null);
    if (micOn || micTrackRef.current) {
      micTrackRef.current?.stop();
      micTrackRef.current = null;
      setMicOn(false);
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      micTrackRef.current = s.getAudioTracks()[0] ?? null;
      setMicOn(!!micTrackRef.current);
    } catch {
      setErr("Microphone access is off. Enable it in Settings, or go live without it.");
    }
  }

  async function goLive() {
    setErr(null);
    const title = prompt("Stream title (optional)") ?? undefined;
    setStarting(true);
    try {
      const b = await startBroadcast(channelId, { title, micTrack: micTrackRef.current }, () => {
        // native "Stop sharing" → tear our UI down too
        broadcastRef.current = null;
        setSecondsLeft(null);
        if (videoRef.current) videoRef.current.srcObject = null;
        setStatus({ live: false });
        poll();
      });
      broadcastRef.current = b;
      setStarting(false);
      setPreview(true); // show what's being streamed first; broadcaster can Hide it
      await poll(); // flips to the broadcaster view; the effect below attaches the stream
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "NotAllowedError" || name === "NotReadableError") {
        setErr("Screen share was blocked or cancelled — tap Go live and pick a window.");
      } else {
        setErr(e instanceof Error ? e.message : "Could not start the stream.");
      }
    }
    setStarting(false);
  }

  async function endBroadcast(auto = false) {
    broadcastRef.current?.stop();
    broadcastRef.current = null;
    micTrackRef.current?.stop();
    micTrackRef.current = null;
    setMicOn(false);
    setSecondsLeft(null);
    await fetch(`/api/channels/${channelId}/stream`, { method: "DELETE" }).catch(() => {});
    if (videoRef.current) videoRef.current.srcObject = null;
    await poll();
    if (auto) alert("Your daily streaming time is up. Stream ended.");
  }

  function toggleMute() {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted) {
      setShowUnmutePrompt(false);
      v.play().catch(() => {});
    }
  }

  // Tapping the video only shows/hides the controls — it never pauses.
  // Pausing happens only when the user taps the play/pause button itself.
  function tapVideo() {
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    setControlsShown((s) => {
      const next = !s;
      if (next) controlsTimer.current = setTimeout(() => setControlsShown(false), 3500);
      return next;
    });
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    if (v.paused) {
      userPausedRef.current = false;
      setPaused(false);
      setControlsShown(false);
      v.play().catch(() => {});
    } else {
      userPausedRef.current = true;
      setPaused(true);
      setControlsShown(true);
      v.pause();
    }
  }

  // Enter/exit real fullscreen alongside the CSS overlay. On iOS Safari
  // requestFullscreen on a <div> is a no-op — the overlay alone covers it.
  useEffect(() => {
    const el = fsRef.current;
    if (expanded && el && !document.fullscreenElement) {
      const rq =
        el.requestFullscreen ||
        (el as unknown as { webkitRequestFullscreen?: () => Promise<void> }).webkitRequestFullscreen;
      Promise.resolve(rq?.call(el)).catch(() => {});
    } else if (!expanded && document.fullscreenElement) {
      Promise.resolve(document.exitFullscreen?.()).catch(() => {});
    }
    const onFsChange = () => {
      if (!document.fullscreenElement) setExpanded(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, [expanded]);

  // A live stream should just keep playing. Only an explicit user pause
  // (togglePlay) stops it — any other pause gets auto-resumed silently.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || iAmLive) return;
    const onPlay = () => setPaused(false);
    const onPause = () => { if (!userPausedRef.current) v.play().catch(() => {}); else setPaused(true); };
    const onVisible = () => {
      if (document.visibilityState === "visible" && !userPausedRef.current) v.play().catch(() => {});
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [showPlayer, iAmLive]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!showPlayer && !(canBroadcast && isDesktop)) {
    if (canBroadcast && !isDesktop && !hintDismissed && channelId) {
      return (
        <div className="flex items-center gap-2 px-4 py-2 border-b border-[var(--border)] bg-white/[0.02]">
          <Radio className="w-3.5 h-3.5 text-red-400 shrink-0" />
          <p className="text-[11px] text-gray-400 flex-1">
            Want to go live? Open <span className="text-white font-medium">ryzr.app</span> on a desktop browser and share your screen. This app is for watching streams.
          </p>
          <button
            onClick={() => {
              setHintDismissed(true);
              try { localStorage.setItem("ryzr_golive_hint", "1"); } catch { /* ignore */ }
            }}
            className="text-gray-500 hover:text-white shrink-0 p-1"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }
    return err ? <p className="px-4 py-2 text-xs text-[var(--red)] border-b border-[var(--border)]">{err}</p> : null;
  }

  // Broadcaster: slim bar so the chat stays visible while you stream. Your
  // own screen is right in front of you — a small collapsible preview is
  // enough to sanity-check the feed.
  if (iAmLive) {
    return (
      <div className="border-b border-[var(--border)] bg-black/40">
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded bg-red-600 text-white">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE
          </span>
          <span className="text-xs text-gray-400 truncate">You&apos;re streaming — chat is below</span>
          <button
            onClick={() => setShowViewers((v) => !v)}
            className={`flex items-center gap-1 text-[11px] shrink-0 px-1.5 py-0.5 rounded hover:text-white ${showViewers ? "text-white bg-white/10" : "text-gray-400"}`}
            aria-label="Who's watching"
            aria-expanded={showViewers}
          >
            <Eye className="w-3 h-3" /> {viewerCount}
          </button>
          {secondsLeft !== null && secondsLeft <= 300 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-yellow-500 text-black shrink-0">{fmt(secondsLeft)} left</span>
          )}
          <button onClick={() => setPreview((p) => !p)} className="ml-auto text-xs text-gray-400 hover:text-white shrink-0">
            {preview ? "Hide" : "Preview"}
          </button>
          <button onClick={() => endBroadcast()} className="text-[11px] font-semibold px-2 py-1 rounded bg-white text-black flex items-center gap-1 shrink-0">
            <X className="w-3 h-3" /> End
          </button>
        </div>
        {showViewers && (
          <div className="px-3 pb-2">
            <p className="text-[11px] text-gray-500 mb-1.5">
              {viewers === null
                ? "Viewer list isn't available yet."
                : viewers.length === 0
                  ? "No one's watching yet."
                  : `Watching now (${viewers.length})`}
            </p>
            {!!viewers?.length && (
              <ul className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                {viewers.map((v) => (
                  <li key={v.id}>
                    <Link
                      href={v.handle ? `/profile/${v.handle}` : "#"}
                      target="_blank"
                      className="flex items-center gap-2 text-xs text-gray-200 hover:text-white"
                    >
                      {v.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarSrc(v.avatarUrl)} alt="" className="w-5 h-5 rounded-full object-cover shrink-0" />
                      ) : (
                        <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px] shrink-0">
                          {(v.handle ?? "?").charAt(0).toUpperCase()}
                        </span>
                      )}
                      <span className="truncate">@{v.handle ?? "unknown"}</span>
                      {v.verified && <VerifiedBadge className="w-3 h-3 shrink-0" />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className={`w-full bg-black object-contain ${preview ? "max-h-40" : "h-0"}`}
        />
        {err && <p className="px-3 pb-2 text-xs text-[var(--red)]">{err}</p>}
      </div>
    );
  }

  const playerInner = (
    <>
          <video
            ref={videoRef}
            playsInline
            autoPlay
            muted={muted}
            onClick={tapVideo}
            className={
              expanded
                ? "max-h-full max-w-full w-auto h-auto bg-black object-contain"
                : "w-full bg-black object-contain max-h-[46vh]"
            }
          />

          {expanded && (
            <button
              onClick={() => setExpanded(false)}
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
              aria-label="Exit fullscreen"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {/* Play/pause — shown only while paused or when the viewer tapped
              the video to reveal the controls. Tapping the video never
              pauses; only this button does. */}
          {!iAmLive && (paused || controlsShown) && (
            <div
              onClick={tapVideo}
              className="absolute inset-0 flex items-center justify-center bg-black/30"
            >
              <button
                onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                aria-label={paused ? "Play" : "Pause"}
                className="w-16 h-16 rounded-full bg-black/55 text-white flex items-center justify-center"
              >
                {paused
                  ? <Play className="w-7 h-7 fill-current translate-x-0.5" />
                  : <Pause className="w-7 h-7 fill-current" />}
              </button>
            </div>
          )}

          {/* Expanded = near-pure video: LIVE tag + X stay, everything else
              (title, handle, fullscreen toggle) is hidden. */}
          <div className="absolute top-2 left-2 flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded bg-red-600 text-white pointer-events-none">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" /> LIVE
          </div>

          {!expanded && status.title && (
            <div className="absolute bottom-2 left-2 text-xs text-white/90 bg-black/50 px-2 py-0.5 rounded max-w-[60%] truncate">
              {status.title}
            </div>
          )}

          {/* Autoplay-with-sound almost always gets blocked by the browser on
              first join — make the fallback obvious instead of a tiny icon. */}
          {!iAmLive && showUnmutePrompt && muted && (
            <button
              onClick={(e) => { e.stopPropagation(); toggleMute(); }}
              className="absolute inset-0 flex items-center justify-center bg-black/40"
            >
              <span className="flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-full bg-white text-black">
                <VolumeX className="w-4 h-4" /> Tap to unmute
              </span>
            </button>
          )}

          {/* viewer controls */}
          {!iAmLive && !expanded && (
            <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
              {status.broadcaster && (
                <span className="text-[11px] text-white/80 bg-black/50 px-2 py-0.5 rounded">@{status.broadcaster.handle}</span>
              )}
              <button onClick={toggleMute} className="w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center" aria-label={muted ? "Unmute" : "Mute"}>
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => setExpanded((e) => !e)} className="w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center" aria-label="Fullscreen">
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* expanded: keep just a mute toggle, bottom-right, out of the way */}
          {!iAmLive && expanded && (
            <button
              onClick={toggleMute}
              className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center"
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}

          {/* broadcaster controls */}
          {iAmLive && (
            <div className="absolute top-2 right-2 flex items-center gap-2">
              <span className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-black/60 text-white">
                <Eye className="w-3 h-3" /> {viewerCount}
              </span>
              {secondsLeft !== null && secondsLeft <= 300 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-yellow-500 text-black">{fmt(secondsLeft)} left</span>
              )}
              <button onClick={() => endBroadcast()} className="text-[11px] font-semibold px-2 py-1 rounded bg-white text-black flex items-center gap-1">
                <X className="w-3 h-3" /> End
              </button>
            </div>
          )}
    </>
  );

  return (
    <div className="border-b border-[var(--border)] bg-black/40">
      {showPlayer &&
        (expanded && mounted
          ? createPortal(
              <div
                ref={fsRef}
                className="fixed inset-0 z-[9999] bg-black flex items-center justify-center overflow-hidden"
                style={{ height: "100dvh", width: "100vw" }}
              >
                {playerInner}
              </div>,
              document.body
            )
          : (
            <div ref={wrapRef} className="relative bg-black">
              {playerInner}
            </div>
          ))}

      {err && showPlayer && <p className="px-4 py-1.5 text-xs text-[var(--red)]">{err}</p>}

      {canBroadcast && isDesktop && !status.live && !iAmLive && (
        <div className="flex items-center">
          <button
            onClick={goLive}
            disabled={starting}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
          >
            {starting ? <CandleLoader size={13} /> : <Radio className="w-4 h-4" />}
            {starting ? "Starting…" : "Go live — share your screen"}
          </button>
          <button
            onClick={toggleMic}
            title={micOn ? "Mic on — will be included" : "Turn mic on before going live"}
            className={`shrink-0 flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-l border-[var(--border)] transition-colors ${
              micOn ? "text-[var(--green)]" : "text-gray-500 hover:text-white"
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            {micOn ? "Mic on" : "Mic"}
          </button>
        </div>
      )}
      {canBroadcast && isDesktop && err && !starting && !showPlayer && (
        <p className="px-4 pb-2 text-xs text-[var(--red)]">{err}</p>
      )}
    </div>
  );
}
