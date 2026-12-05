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
    if (delta < 0 && delta > -24) delta = 0; // already close enough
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

let stopActive: (() => void) | null = null;

/** Call right after focusing `el`. Positions it once the keyboard has settled. */
export function keepAboveKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  stopActive?.(); // only one field is ever being tracked
  const vv = window.visualViewport;
  // Wait for the keyboard animation (a burst of resize events) to finish and
  // adjust once. Correcting on every frame fought iOS's own scrolling and
  // bounced the page up and down.
  let settle: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    clearTimeout(settle);
    settle = setTimeout(() => reveal(el), 180);
  };
  vv?.addEventListener("resize", run);
  // Content loading in above the field (e.g. comments arriving) pushes it
  // back down — re-check whenever the page changes size.
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
  ro?.observe(document.body);
  // Fallbacks for when no resize fires (keyboard already up, desktop).
  const timers = [300, 900, 1600].map((ms) => setTimeout(run, ms));
  const stop = () => {
    vv?.removeEventListener("resize", run);
    ro?.disconnect();
    timers.forEach(clearTimeout);
    clearTimeout(settle);
    clearTimeout(final);
    if (stopActive === stop) stopActive = null;
  };
  const final = setTimeout(stop, 2600);
  stopActive = stop;
}

/** Focus a thread's comment box during the tap itself — iOS only raises the
 *  keyboard for a focus() made inside the user's gesture. */
export function focusCommentInput(threadId: string) {
  const el = document.querySelector<HTMLInputElement>(`input[data-comment-input="${threadId}"]`);
  if (!el) return;
  el.focus({ preventScroll: true });
  keepAboveKeyboard(el);
}
