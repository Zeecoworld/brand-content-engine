// signals.mjs, Google Trends insight for each brand. Free sources, no key:
//   1. Google Trends RELATED QUERIES (rising + top) for the brand's seed
//      topics, Nigeria + US (trends.mjs; SerpApi if SERPAPI_KEY is set)
//   2. Google Trends DAILY TRENDING SEARCHES RSS (NG + US), kept only when
//      the topic is relevant to the brand (newsjacking candidates)
//   3. Google News RSS for the brand's topics (Nigeria edition)
// Each source is fetched independently with a timeout; a blocked source is
// recorded in `sources` and never breaks the refresh. Everything returned is
// a candidate for the Ideas tab ("insight" = why it is worth posting now).
import { xfetch } from "./llm.mjs";
import { risingFor } from "./trends.mjs";
import { brandById } from "./brands.mjs";

const UA = { "User-Agent": "Mozilla/5.0 (compatible; brand-content-engine/1.0)", "Accept-Language": "en-NG,en;q=0.9" };
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", mdash: "-", ndash: "–" };
export const decodeEntities = (s) => String(s ?? "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
export const stripTags = (s) => decodeEntities(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const clip = (v, n) => stripTags(v).slice(0, n);

/** Parse an RSS/Atom feed: Google Trends daily RSS (ht:approx_traffic, ht:news_item_title) and Google News. */
export function parseRss(xml, feed = {}) {
  const items = [];
  const blocks = String(xml ?? "").match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/g) || [];
  for (const b of blocks) {
    const tag = (name) => { const m = b.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? stripTags(m[1]) : ""; };
    let title = tag("title");
    if (!title) continue;
    let publisher = "";
    if (feed.kind === "news") { const m = title.match(/^(.*\S)\s+-\s+([^-]{2,60})$/); if (m) { title = m[1]; publisher = m[2]; } }
    const traffic = tag("ht:approx_traffic");
    const pub = tag("pubDate") || tag("published") || tag("updated");
    items.push({
      title, publisher, link: tag("link") || (b.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? ""),
      publishedAt: pub && !isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : null,
      description: clip(tag("description") || tag("summary"), 280),
      traffic: traffic || null, trafficNum: traffic ? Number(String(traffic).replace(/[^0-9]/g, "")) || 0 : 0,
      context: [...b.matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map((m) => stripTags(m[1])).filter(Boolean).slice(0, 2).join(" · "),
    });
  }
  return items;
}

// Never newsjack tragedy, crime, politics or faith: brands stay out of it.
const REJECT = [
  [/\b(dead|dies|died|death|killed|kills|murder\w*|shot dead|kidnap\w*|abduct\w*|rape\w*|suicide|burial|funeral|tragedy|crash(es|ed)?|explosion|flood(s|ing)?|fire outbreak|attack(s|ed)?|bomb\w*|terror\w*|insurgen\w*|bandit\w*)\b/i, "tragedy/crime"],
  [/\b(election|elections|primaries|senator|governor|president|tinubu|atiku|obi|apc|pdp|lp|inec|tribunal|impeach\w*|politic\w*|coup)\b/i, "politics"],
  [/\b(church|mosque|pastor|imam|prophet|sermon|crusade)\b/i, "religion"],
  [/\b(celebrity|bbnaija|big brother|nollywood|singer|rapper|wedding|divorce|scandal|leaked)\b/i, "celebrity/gossip"],
  [/\b(betting|bet9ja|sportybet|casino|forex signal|ponzi|crypto giveaway|investment doubling)\b/i, "betting/scam"],
  [/\b(porn|nude|sex tape|xxx|escort)\b/i, "adult"],
];
export function rejectReason(text) {
  const t = String(text || "");
  for (const [re, why] of REJECT) if (re.test(t)) return why;
  return null;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** How many distinct brand keywords occur as whole words/phrases in the text. */
export function relevance(brand, text) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const t = String(text || "").toLowerCase();
  let n = 0;
  for (const k of b.keywords) if (new RegExp(`(^|[^a-z0-9])${escRe(k)}([^a-z0-9]|$)`, "i").test(t)) n++;
  return n;
}

const nz = (g) => (g === "NG" ? "https://trends.google.com/trending/rss?geo=NG" : `https://trends.google.com/trending/rss?geo=${g}`);
export function brandFeeds(brand) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const feeds = [
    { id: "gtrends-ng", source: "Google Trends Nigeria", geo: "NG", kind: "trends", weight: 26, url: nz("NG") },
    { id: "gtrends-us", source: "Google Trends US", geo: "US", kind: "trends", weight: 16, url: nz("US") },
  ];
  b.newsQueries.forEach((q, i) => feeds.push({ id: `gnews-${i}`, source: "Google News Nigeria", geo: "NG", kind: "news", weight: 22, url: `https://news.google.com/rss/search?q=${encodeURIComponent(q)}%20when%3A7d&hl=en-NG&gl=NG&ceid=NG:en` }));
  return feeds;
}

async function fetchFeed(feed, fetchFn, timeout) {
  const r = await fetchFn(feed.url, { headers: UA }, { timeout, label: feed.source });
  if (!r.ok) throw new Error(`${feed.source} answered ${r.status}`);
  return parseRss(await r.text(), feed);
}

const sparkFrom = (c) => {
  let s = 0;
  if (c.kind === "rising") s = (c.breakout ? 84 : 58) + Math.min(14, Math.log10((c.value || 0) + 1) * 4);
  else if (c.kind === "top") s = 46 + Math.min(10, (c.value || 0) / 10);
  else if (c.kind === "trends") s = 56 + Math.min(18, Math.log10((c.trafficNum || 0) + 1) * 3);
  else s = 46; // news
  s += Math.min(12, (c.relevance || 0) * 4);
  return Math.max(1, Math.min(100, Math.round(s)));
};

/** Collect + rank candidates for one brand. Never throws: failures are listed in `sources`. */
export async function collectSignals(brand, { fetchFn = xfetch, now = Date.now(), timeout = 12000, rising = risingFor, maxCandidates = 40 } = {}) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const sources = [], candidates = [];

  // 1) related queries for the brand's seed topics
  try {
    const r = await rising(b.trendSeeds, { geos: ["NG", "US"], time: "now 7-d", property: "" });
    sources.push({ id: "trends-related", source: r.provider, ok: !r.blocked, count: r.rows.length, error: r.blocked ? "Google Trends is rate-limiting this server (try again later or set SERPAPI_KEY)" : null });
    for (const row of r.rows) {
      const kindLabel = row.breakout ? "breakout" : row.kind;
      candidates.push({ query: row.query, kind: row.kind, breakout: !!row.breakout, value: row.value, geo: row.geo, seed: row.seed, pillar: row.pillar,
        source: "Google Trends related queries", insight: `${row.breakout ? "Breakout" : row.kind === "rising" ? "Rising" : "Top"} search related to “${row.seed}” in ${row.geo === "NG" ? "Nigeria" : "the US"}`,
        relevance: Math.max(1, relevance(b, `${row.query} ${row.seed}`)), kindLabel });
    }
  } catch (e) { sources.push({ id: "trends-related", source: "Google Trends related queries", ok: false, count: 0, error: String(e.message).slice(0, 160) }); }

  // 2 + 3) trending-now RSS and brand-topic news
  const results = await Promise.allSettled(brandFeeds(b).map(async (f) => ({ f, items: await fetchFeed(f, fetchFn, timeout) })));
  results.forEach((res, i) => {
    const f = brandFeeds(b)[i];
    if (res.status === "rejected") { sources.push({ id: f.id, source: f.source, ok: false, count: 0, error: String(res.reason?.message || res.reason).slice(0, 160) }); return; }
    sources.push({ id: f.id, source: f.source, ok: true, count: res.value.items.length, error: null });
    for (const it of res.value.items) {
      const text = `${it.title} ${it.context} ${it.description}`;
      if (rejectReason(text)) continue;
      const rel = relevance(b, text);
      if (f.kind === "trends" && rel === 0) continue; // generic trending searches only matter when on-topic
      if (f.kind === "news" && rel === 0 && f.id !== "gnews-0") { /* news queries are already topical: keep but low relevance */ }
      candidates.push({ query: it.title, kind: f.kind, breakout: false, value: 0, trafficNum: it.trafficNum, geo: f.geo, pillar: null,
        source: f.source, link: it.link, publisher: it.publisher, publishedAt: it.publishedAt,
        insight: f.kind === "trends" ? `Trending in ${f.geo === "NG" ? "Nigeria" : "the US"} now${it.traffic ? ` (${it.traffic} searches)` : ""}${it.context ? `, ${it.context}` : ""}` : `In the news${it.publisher ? ` (${it.publisher})` : ""}: ${it.title}`,
        relevance: rel });
    }
  });

  // dedupe on a normalised query, keep the best-scoring copy, rank
  const seen = new Map();
  for (const c of candidates) {
    c.spark = sparkFrom(c);
    const key = c.query.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key) continue;
    const prev = seen.get(key);
    if (!prev || c.spark > prev.spark) seen.set(key, { ...c, sources: [...new Set([...(prev?.sources || []), c.source])] });
    else prev.sources = [...new Set([...(prev.sources || []), c.source])];
  }
  const ranked = [...seen.values()].sort((a, b2) => b2.spark - a.spark).slice(0, maxCandidates);
  return { brand: b.id, at: new Date(now).toISOString(), candidates: ranked, sources, anyLive: sources.some((s) => s.ok && s.count > 0) };
}

/** Compact "insights" shown on the Ideas tab. */
export function summariseInsights(signals) {
  const c = signals?.candidates || [];
  const pick = (f, n) => c.filter(f).slice(0, n).map((x) => ({ query: x.query, spark: x.spark, geo: x.geo, breakout: x.breakout, insight: x.insight, source: x.source, link: x.link || null }));
  return {
    rising: pick((x) => x.kind === "rising", 8),
    trendingNow: pick((x) => x.kind === "trends", 6),
    news: pick((x) => x.kind === "news", 6),
    top: pick((x) => x.kind === "top", 6),
  };
}
