// Keep a focused field visible above the on-screen keyboard.
//
// iOS (Safari and our WKWebView) overlays the keyboard instead of resizing
// the page, and it animates in for ~300ms after focus — so scrolling a field
// into view at focus time lands it under the keyboard. Instead, watch the
// visual viewport (which does shrink) and nudge the field up once the
// keyboard has settled.

const MARGIN = 12;

function scrollParent(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && p !== document.body) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
    p = p.parentElement;
  }
  return null;
}

// Last measured keyboard height (px), so a field can be placed before the
// keyboard opens. Until we've seen one, guess from the screen size.
let lastKeyboardHeight = 0;
function keyboardHeightGuess() {
  return lastKeyboardHeight || Math.round(window.innerHeight * 0.47);
}

function visibleBottomFor(kbHeight: number) {
  return window.innerHeight - kbHeight - MARGIN;
}

// While the keyboard is up, iOS pans its own view to keep the focused field
// visible and counter-moves any page scroll we make — so scrolling repeatedly
// just ping-pongs the page. Correct at most once, and only if the field is
// actually hidden behind the keyboard.
function reveal(el: HTMLElement) {
  const vv = window.visualViewport;
  if (!vv || !el.isConnected || document.activeElement !== el) return false;
  let kb = window.innerHeight - vv.height;
  if (kb > 100) lastKeyboardHeight = kb;
  // Focused on a phone but the keyboard hasn't finished opening yet — plan for
  // where it will be, so we don't have to move again once it's up.
  else if (window.matchMedia?.("(pointer: coarse)").matches) kb = keyboardHeightGuess();
  else kb = 0;
  const rect = el.getBoundingClientRect();
  // Position on screen = layout position minus how far iOS has panned the
  // view. (Use pageTop - scrollY, not offsetTop: in the app's WKWebView
  // offsetTop just echoes the page scroll.)
  const panned = Math.max(0, vv.pageTop - window.scrollY);
  const bottomOnScreen = rect.bottom - panned;
  // The visual viewport already stops above the keyboard's ↑ ↓ ✓ bar.
  const visibleBottom = window.innerHeight - kb - MARGIN;
  if (bottomOnScreen <= visibleBottom) return false;
  const sp = scrollParent(el);
  const delta = bottomOnScreen - visibleBottom;
  if (sp) sp.scrollBy({ top: delta, behavior: "auto" });
  else window.scrollBy({ top: delta, behavior: "auto" });
  return true;
}

/** Correct the field's position right now, synchronously — call from a layout
 *  effect when content above it changes, so the fix lands in the same frame
 *  and the user never sees it hidden. */
export function revealNow(el: HTMLElement | null) {
  if (el) reveal(el);
}

let stopActive: (() => void) | null = null;

/** Call right after focusing `el` (or when content above it changes). */
export function keepAboveKeyboard(el: HTMLElement | null) {
  if (!el || typeof window === "undefined") return;
  stopActive?.(); // only one field is ever being tracked
  const vv = window.visualViewport;
  let corrected = false;
  let settle: ReturnType<typeof setTimeout> | undefined;
  // Wait for the keyboard animation (a burst of resize events) to finish.
  const run = () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      if (!corrected && reveal(el)) corrected = true;
    }, 200);
  };
  vv?.addEventListener("resize", run);
  // Content loading in above the field (e.g. comments arriving) pushes it down.
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(run) : null;
  ro?.observe(document.body);
  const first = setTimeout(run, 350); // in case no resize fires (keyboard already up)
  const stop = () => {
    vv?.removeEventListener("resize", run);
    ro?.disconnect();
    clearTimeout(first);
    clearTimeout(settle);
    clearTimeout(final);
    if (stopActive === stop) stopActive = null;
  };
  const final = setTimeout(stop, 2000);
  stopActive = stop;
}

/** Focus a field, first moving the page so it lands just above where the
 *  keyboard will be — iOS then has no reason to scroll on its own. */
export function focusAboveKeyboard(el: HTMLInputElement | HTMLTextAreaElement | null) {
  if (!el || typeof window === "undefined") return;
  const vv = window.visualViewport;
  const keyboardUp = !!vv && window.innerHeight - vv.height > 100;
  if (!keyboardUp) {
    const target = visibleBottomFor(keyboardHeightGuess());
    const delta = el.getBoundingClientRect().bottom - target;
    if (Math.abs(delta) > 4) {
      const sp = scrollParent(el);
      if (sp) sp.scrollBy({ top: delta, behavior: "auto" });
      else window.scrollBy({ top: delta, behavior: "auto" });
    }
  }
  el.focus({ preventScroll: true });
  keepAboveKeyboard(el);
}

/** Focus a thread's comment box during the tap itself (iOS only raises the
 *  keyboard for a focus inside the user's gesture). */
export function focusCommentInput(threadId: string) {
  focusAboveKeyboard(document.querySelector<HTMLInputElement>(`input[data-comment-input="${threadId}"]`));
}
