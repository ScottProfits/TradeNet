import { NextRequest } from "next/server";

// GET /api/ticker-news?symbol=NVDA — today's price move and the latest
// headlines for one ticker (Yahoo Finance), so the ticker page can show why
// it's moving.

type NewsItem = { title: string; source: string; url: string; published: string };

// Map what traders post to Yahoo's symbols: BTC/USD → BTC-USD,
// NQ1! / MNQ1! → NQ=F (micros share the full contract's news), $SPY → SPY.
const MICROS: Record<string, string> = { MNQ: "NQ", MES: "ES", MYM: "YM", M2K: "RTY", MGC: "GC", MCL: "CL", MBT: "BTC" };
// Futures have thin, stale feeds of their own — also read the matching
// index/market feed, and know the words a relevant headline would use.
const EXTRA_FEED: Record<string, string> = { "NQ=F": "^NDX", "ES=F": "^GSPC", "YM=F": "^DJI", "RTY=F": "^RUT" };
const ALIASES: Record<string, string[]> = {
  "NQ=F": ["nasdaq", "tech stocks"], "ES=F": ["s&p 500", "s&p"], "YM=F": ["dow"], "RTY=F": ["russell", "small-cap", "small cap"],
  "GC=F": ["gold"], "CL=F": ["oil", "crude"], "BTC-USD": ["bitcoin", "btc", "crypto"], "ETH-USD": ["ethereum", "ether", "crypto"],
  SPY: ["s&p 500", "s&p"], QQQ: ["nasdaq"],
};
function keywords(symbol: string, name: string | null) {
  const words = new Set<string>(ALIASES[symbol] ?? []);
  const root = symbol.replace(/[-=].*$/, "").toLowerCase();
  if (root.length >= 2) words.add(root);
  // "NVIDIA Corporation" → "nvidia"; "Tesla, Inc." → "tesla"
  const first = name?.split(/[\s,.]+/)[0]?.toLowerCase();
  if (first && first.length >= 3 && !["the", "state", "invesco", "ishares", "spdr"].includes(first)) words.add(first);
  return [...words];
}

function yahooSymbol(raw: string) {
  let s = raw.trim().toUpperCase().replace(/^\$/, "");
  s = s.replace("/", "-");
  const fut = s.match(/^([A-Z0-9]+?)\d*!$/);
  if (fut) {
    const root = MICROS[fut[1]] ?? fut[1];
    return root === "BTC" ? "BTC-USD" : `${root}=F`;
  }
  return s;
}

const decode = (t: string) =>
  t
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .trim();

async function news(symbol: string): Promise<NewsItem[]> {
  try {
    const res = await fetch(
      `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(symbol)}&region=US&lang=en-US`,
      { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 300 }, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .map((m) => {
        const b = m[1];
        const title = decode(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
        const url = decode(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
        const source = decode(b.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] ?? "") || "Yahoo Finance";
        const pub = b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]?.trim();
        const d = pub ? new Date(pub) : null;
        return { title, url, source, published: d && !isNaN(d.getTime()) ? d.toISOString() : "" };
      })
      .filter((n) => n.title && /^https?:\/\//.test(n.url));
  } catch {
    return [];
  }
}

async function quote(symbol: string) {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" }, next: { revalidate: 60 }, signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return null;
    const meta = (await res.json())?.chart?.result?.[0]?.meta;
    const price: number | undefined = meta?.regularMarketPrice;
    if (typeof price !== "number") return null;
    const prev: number | undefined = meta.chartPreviousClose ?? meta.previousClose;
    const change: number | null =
      typeof meta.regularMarketChangePercent === "number"
        ? meta.regularMarketChangePercent
        : prev
          ? ((price - prev) / prev) * 100
          : null;
    return { price, change, name: (meta.longName ?? meta.shortName ?? null) as string | null };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("symbol") ?? "";
  if (!raw.trim()) return new Response("Missing symbol", { status: 400 });
  const symbol = yahooSymbol(raw);
  const extra = EXTRA_FEED[symbol];
  const [own, more, q] = await Promise.all([news(symbol), extra ? news(extra) : Promise.resolve([]), quote(symbol)]);

  // Merge, de-dupe, newest first — then put headlines that actually mention
  // this ticker ahead of the loosely related ones Yahoo mixes in.
  const seen = new Set<string>();
  const all = [...own, ...more]
    .filter((n) => !seen.has(n.title) && seen.add(n.title))
    .sort((a, b) => (b.published || "").localeCompare(a.published || ""));
  const words = keywords(symbol, q?.name ?? null);
  const mentions = (t: string) => {
    const lower = t.toLowerCase();
    return words.some((w) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\&]/g, "\\$&")}([^a-z0-9]|$)`).test(lower));
  };
  const relevant = all.filter((n) => mentions(n.title));
  const items = (relevant.length >= 3 ? relevant : [...relevant, ...all.filter((n) => !mentions(n.title))]).slice(0, 10);

  return Response.json(
    { symbol, quote: q, news: items },
    { headers: { "Cache-Control": "public, s-maxage=120, stale-while-revalidate=600" } }
  );
}
