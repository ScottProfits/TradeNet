"use client";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";

// The candles of the Ryzr logo, in the 620×620 logo's own pixels (measured
// from the native splash image). The overlay shows the logo with these
// painted out, then grows them back in.
const CANDLES = [
  { x: 59, w: 31, bodyTop: 445, bodyBottom: 504, wickTop: 411, wickBottom: 539, color: "#3cd271" },
  { x: 98, w: 32, bodyTop: 471, bodyBottom: 520, wickTop: 447, wickBottom: 562, color: "#da3a3d" },
  { x: 138, w: 33, bodyTop: 420, bodyBottom: 489, wickTop: 394, wickBottom: 504, color: "#36d271" },
  { x: 180, w: 35, bodyTop: 318, bodyBottom: 448, wickTop: 283, wickBottom: 474, color: "#35d571" },
  { x: 222, w: 36, bodyTop: 265, bodyBottom: 374, wickTop: 235, wickBottom: 396, color: "#33d373" },
  { x: 267, w: 33, bodyTop: 199, bodyBottom: 297, wickTop: 164, wickBottom: 297, color: "#35d074" },
  { x: 309, w: 37, bodyTop: 142, bodyBottom: 260, wickTop: 113, wickBottom: 299, color: "#e24245" },
];

// The native splash is a 2732² image drawn aspect-fill, with the 620px logo
// in the centre — so on screen the logo is this fraction of the longer side.
const LOGO_SIZE = "calc(max(100vw, 100vh) * 0.22694)";

const STAGGER_MS = 90;
const GROW_MS = 320;
const HOLD_MS = 350;
const FADE_MS = 350;
const SHOWN_KEY = "ryzr-splash-shown";

async function hideNative(fadeOutDuration: number) {
  try {
    const { SplashScreen } = await import("@capacitor/splash-screen");
    await SplashScreen.hide({ fadeOutDuration });
  } catch {
    /* plugin not in this native build — nothing to hide */
  }
}

// The native launch splash is held (launchAutoHide: false) until the page has
// mounted. On a cold start we swap it for an identical web copy whose candles
// grow in, then fade into the app. The timeout is a failsafe so a slow/failed
// render can never leave a splash stuck on screen.
export default function NativeSplashHide() {
  const [phase, setPhase] = useState<"off" | "ready" | "grow" | "fade">("off");
  const started = useRef(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let firstLaunch = true;
    try {
      firstLaunch = !sessionStorage.getItem(SHOWN_KEY);
      sessionStorage.setItem(SHOWN_KEY, "1");
    } catch {
      /* storage unavailable — treat as first launch */
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (firstLaunch && !reduced) {
      setPhase("ready"); // the overlay's image load takes it from here
      const failsafe = setTimeout(() => {
        void hideNative(250);
        setPhase("off");
      }, 8000);
      return () => clearTimeout(failsafe);
    }

    // Plain path: hide once the first real paint has happened.
    let cancelled = false;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        if (!cancelled) void hideNative(250);
      });
    });
    const failsafe = setTimeout(() => void hideNative(250), 8000);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      clearTimeout(failsafe);
    };
  }, []);

  // Once the logo has painted (identical to the native splash, minus the
  // candles), drop the native splash instantly and run the animation.
  const onLogoReady = () => {
    if (started.current) return;
    started.current = true;
    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        await hideNative(0);
        setPhase("grow");
        const growTotal = STAGGER_MS * (CANDLES.length - 1) + GROW_MS;
        setTimeout(() => setPhase("fade"), growTotal + HOLD_MS);
        setTimeout(() => setPhase("off"), growTotal + HOLD_MS + FADE_MS);
      })
    );
  };

  const onLogoError = () => {
    void hideNative(250);
    setPhase("off");
  };

  if (phase === "off") return null;

  return (
    <div
      aria-hidden
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black"
      style={{
        opacity: phase === "fade" ? 0 : 1,
        transition: `opacity ${FADE_MS}ms ease-out`,
        pointerEvents: phase === "fade" ? "none" : "auto",
      }}
    >
      <div className="relative shrink-0" style={{ width: LOGO_SIZE, height: LOGO_SIZE }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/splash/logo-v2.png"
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full"
          onLoad={onLogoReady}
          onError={onLogoError}
          ref={(el) => {
            // Cached images can finish before React attaches onLoad.
            if (el?.complete && el.naturalWidth > 0) onLogoReady();
          }}
        />
        <svg viewBox="0 0 620 620" className="absolute inset-0 w-full h-full overflow-visible">
          <defs>
            <filter id="splash-candle-glow" x="-50%" y="-20%" width="200%" height="140%">
              <feGaussianBlur stdDeviation="4" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {CANDLES.map((c, i) => (
            <g
              key={i}
              filter="url(#splash-candle-glow)"
              style={{
                transformBox: "fill-box",
                transformOrigin: "50% 100%",
                transform: phase === "ready" ? "scaleY(0)" : "scaleY(1)",
                opacity: phase === "ready" ? 0 : 1,
                transition: `transform ${GROW_MS}ms cubic-bezier(0.2, 0.9, 0.3, 1.15) ${i * STAGGER_MS}ms, opacity 120ms linear ${i * STAGGER_MS}ms`,
              }}
            >
              <rect
                x={c.x + c.w / 2 - 2.5}
                y={c.wickTop}
                width={5}
                height={c.wickBottom - c.wickTop}
                rx={2.5}
                fill={c.color}
              />
              <rect x={c.x} y={c.bodyTop} width={c.w} height={c.bodyBottom - c.bodyTop} rx={4} fill={c.color} />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
