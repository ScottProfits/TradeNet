"use client";
import { useState } from "react";
import { avatarSrc } from "@/lib/avatarSrc";

export { avatarSrc };

interface SafeAvatarProps {
  src?: string | null;
  alt: string;
  initials: string;
  className?: string;
  style?: React.CSSProperties;
}

export default function SafeAvatar({ src, alt, initials, className = "w-9 h-9", style }: SafeAvatarProps) {
  const [failed, setFailed] = useState(false);
  // If the resized copy fails for any reason, fall back to the original once.
  const [useOriginal, setUseOriginal] = useState(false);

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={useOriginal ? src : avatarSrc(src)}
        alt={alt}
        decoding="async"
        className={`${className} rounded-full object-cover shrink-0 bg-white/[0.06]`}
        style={style}
        onError={() => (useOriginal || avatarSrc(src) === src ? setFailed(true) : setUseOriginal(true))}
      />
    );
  }

  return (
    <div className={`${className} rounded-full bg-indigo-500 flex items-center justify-center text-white font-bold shrink-0`} style={style}>
      {initials.slice(0, 2).toUpperCase()}
    </div>
  );
}
