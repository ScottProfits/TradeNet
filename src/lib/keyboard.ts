// Keep a focused field visible above the on-screen keyboard.
//
// iOS (Safari and our WKWebView) overlays the keyboard instead of resizing
// the page, and it animates in for ~300ms after focus — so scrolling a field
// into view at focus time lands it under the keyboard. Instead, watch the
// visual viewport (which does shrink) and nudge the field up once the
// keyboard has settled.

const MARGIN = 16;
// iOS draws its form toolbar (↑ ↓ ✓) floating above the keyboard, on top of
// the page, and the visual viewport doesn't shrink for it — so leave room
// for it below the field, or the field ends up hidden behind the toolbar.
const KEYBOARD_TOOLBAR = 64;

function scrollParent(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== document.body) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
    p = p.parentElement;
  }
  return null;
}

function reveal(el: HTMLElement) {
  const vv = window.visualViewport;
  if (!vv || !el.isConnected || document.activeElement !== el) return;
  const rect = el.getBoundingClientRect();
  const visibleTop = vv.offsetTop + MARGIN;
  // Only reserve toolbar room when a keyboard is actually up (viewport shrunk).
  const keyboardUp = window.innerHeight - vv.height > 100;
  const visibleBottom = vv.offsetTop + vv.height - MARGIN - (keyboardUp ? KEYBOARD_TOOLBAR : 0);
  let delta = 0;
  if (keyboardUp) {
    // Sit the field right on top of the keyboard. iOS's own focus scrolling
    // often overshoots and parks it near the top of the screen with other
    // posts between it and the keyboard — pull it back down too.
    delta = rect.bottom - visibleBottom;
    if (rect.top - delta < visibleTop) delta = rect.top - visibleTop; // taller than the space
  } else if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom;
  else if (rect.top < visibleTop) delta = rect.top - visibleTop;
  if (Math.abs(delta) < 1) return;
  const sp = scrollParent(el);
  // Instant, not smooth: this runs several times while the keyboard animates,
  // and measuring mid-way through a smooth scroll made the corrections stack
  // up and bounce the page up and down.
  if (sp) sp.scrollBy({ top: delta, behavior: "auto" });
  else window.scrollBy({ top: delta, behavior: "auto" });
}

/** Call right after focusing `el`. Re-checks as the keyboard opens. */
export function keepAboveKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  const vv = window.visualViewport;
  let frame = 0;
  const run = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => reveal(el));
  };
  vv?.addEventListener("resize", run);
  // Content loading in above the field (e.g. comments arriving) pushes it
  // back down — re-check whenever the page changes size.
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
  ro?.observe(document.body);
  // Fallbacks for when no resize fires (keyboard already up, desktop).
  const timers = [120, 400, 750, 1200, 1800].map((ms) => setTimeout(run, ms));
  setTimeout(() => {
    vv?.removeEventListener("resize", run);
    ro?.disconnect();
    timers.forEach(clearTimeout);
  }, 2600);
}

// iOS only raises the keyboard for a focus() made during the tap itself. The
// comment box mounts a moment after the tap, so focus a throwaway field now
// (keyboard comes up) and let the real input take focus over from it once it
// renders — focus moving between fields keeps the keyboard up.
export function primeKeyboard() {
  if (typeof document === "undefined") return;
  const tmp = document.createElement("input");
  tmp.setAttribute("aria-hidden", "true");
  tmp.tabIndex = -1;
  // 16px stops iOS zooming in; fixed + transparent so nothing moves.
  tmp.style.cssText =
    "position:fixed;top:40%;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;pointer-events:none;";
  document.body.appendChild(tmp);
  tmp.focus({ preventScroll: true });
  setTimeout(() => tmp.remove(), 1500);
}
