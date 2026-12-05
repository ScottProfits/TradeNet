// Ryzr's loading indicator: three green candles stepping up in an uptrend,
// each growing in turn. `size` is the overall height in px.
export default function CandleLoader({
  size = 28,
  label = "Loading",
  className,
}: {
  size?: number;
  label?: string;
  className?: string;
}) {
  const w = Math.max(4, Math.round(size / 4)); // body width
  const step = Math.round(size * 0.18); // how much each candle sits higher
  const heights = [0.45, 0.6, 0.75]; // each candle a bit taller

  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-flex items-end ${className ?? ""}`}
      style={{ height: size + step * 2, gap: Math.max(2, Math.round(w / 2)) }}
    >
      {heights.map((h, i) => (
        <span
          key={i}
          className="candle-loader-candle relative flex justify-center"
          style={{
            width: w,
            height: size * h,
            marginBottom: step * i,
            animationDelay: `${i * 0.18}s`,
          }}
        >
          {/* wick */}
          <span className="absolute inset-y-0 w-px rounded-full" style={{ background: "var(--green)" }} />
          {/* body */}
          <span
            className="absolute rounded-[2px]"
            style={{
              top: "20%",
              bottom: "15%",
              width: w,
              background: "var(--green)",
              boxShadow: "0 0 8px rgba(0,200,150,0.45)",
            }}
          />
        </span>
      ))}
    </span>
  );
}
