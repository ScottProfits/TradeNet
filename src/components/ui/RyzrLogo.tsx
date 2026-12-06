// Ryzr's mark: the three green candles from the loader, stepping up in an
// uptrend — static, as an SVG so it scales cleanly anywhere.
export default function RyzrLogo({ className = "w-7 h-7" }: { className?: string }) {
  // Same proportions as CandleLoader: bodies 45/60/75% tall, each set higher.
  const candles = [
    { x: 5, wickTop: 15, wickBottom: 29, bodyTop: 17.5, bodyBottom: 27 },
    { x: 13, wickTop: 9, wickBottom: 25.5, bodyTop: 12, bodyBottom: 23 },
    { x: 21, wickTop: 3, wickBottom: 22, bodyTop: 6.5, bodyBottom: 19 },
  ];
  return (
    <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-label="Ryzr">
      <defs>
        <filter id="ryzr-logo-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.1" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#ryzr-logo-glow)" fill="#00C896">
        {candles.map((c, i) => (
          <g key={i}>
            <rect x={c.x + 2.5} y={c.wickTop} width={1} height={c.wickBottom - c.wickTop} rx={0.5} />
            <rect x={c.x} y={c.bodyTop} width={6} height={c.bodyBottom - c.bodyTop} rx={1.2} />
          </g>
        ))}
      </g>
    </svg>
  );
}
