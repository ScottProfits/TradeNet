"use client";
import { Keyboard } from "lucide-react";
import { clsx } from "clsx";

// Shared look for the keyboard + Voice buttons under a post: rounded pills with
// a soft top-lit gradient, a green-tinted icon, and a glow when open.
export const actionPillClass = (active: boolean) =>
  clsx(
    "relative shrink-0 flex items-center justify-center gap-1 rounded-full border text-[12px] font-medium transition-all duration-150 active:scale-95",
    "after:absolute after:-inset-x-1 after:-inset-y-3 after:content-['']",
    active
      ? "border-[var(--green)]/60 bg-[var(--green)]/15 text-[var(--green)] shadow-[0_0_14px_-4px_var(--green)]"
      : "border-white/[0.10] bg-gradient-to-b from-white/[0.08] to-white/[0.02] text-gray-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] [&>svg]:text-[var(--green)] hover:border-[var(--green)]/40 hover:text-white"
  );

export default function CommentPill({ onOpen, active = false }: { onOpen: () => void; active?: boolean }) {
  return (
    <button
      onClick={onOpen}
      aria-label="Write a comment"
      aria-pressed={active}
      className={clsx(actionPillClass(active), "px-4 py-[3px]")}
    >
      <Keyboard className="w-4 h-4" />
    </button>
  );
}
