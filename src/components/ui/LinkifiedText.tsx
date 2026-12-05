"use client";
import { Fragment } from "react";

// Matches http(s)://… and bare www.… addresses.
const URL_RE = /(https?:\/\/[^\s<]+|www\.[^\s<]+)/gi;
// Punctuation that usually ends a sentence rather than the URL.
const TRAILING = /[.,!?;:'")\]]+$/;

/**
 * Plain text with any web addresses turned into tappable links. External
 * links open in a new tab on the web; in the iOS app NativeLinkHandler opens
 * them in the in-app browser sheet.
 */
export default function LinkifiedText({ text, linkClassName }: { text: string; linkClassName?: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    let raw = m[0];
    const trail = raw.match(TRAILING)?.[0] ?? "";
    if (trail) raw = raw.slice(0, -trail.length);
    if (start > last) parts.push(text.slice(last, start));
    const href = raw.startsWith("http") ? raw : `https://${raw}`;
    // Links to Ryzr itself open in place; everything else in a new tab.
    const own = /^https?:\/\/(www\.)?ryzr\.app(\/|$)/i.test(href);
    parts.push(
      <a
        key={start}
        href={href}
        target={own ? undefined : "_blank"}
        rel={own ? undefined : "noopener noreferrer"}
        // Don't trigger the bubble's long-press / double-tap handlers.
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className={linkClassName ?? "underline underline-offset-2 break-all"}
      >
        {raw}
      </a>
    );
    last = start + raw.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}
