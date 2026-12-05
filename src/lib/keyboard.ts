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
  if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom;
  else if (rect.top < visibleTop) delta = rect.top - visibleTop;
  if (Math.abs(delta) < 1) return;
  const sp = scrollParent(el);
  if (sp) sp.scrollBy({ top: delta, behavior: "smooth" });
  else window.scrollBy({ top: delta, behavior: "smooth" });
}

/** Call right after focusing `el`. Re-checks as the keyboard opens. */
export function keepAboveKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  const vv = window.visualViewport;
  const run = () => reveal(el);
  vv?.addEventListener("resize", run);
  // Content loading in above the field (e.g. comments arriving) pushes it
  // back down — re-check whenever the page changes size.
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
  ro?.observe(document.body);
  // Fallbacks for when no resize fires (keyboard already up, desktop).
  const timers = [120, 400, 750, 1200].map((ms) => setTimeout(run, ms));
  setTimeout(() => {
    vv?.removeEventListener("resize", run);
    ro?.disconnect();
    timers.forEach(clearTimeout);
  }, 2500);
}
