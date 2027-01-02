// ideas.mjs, the Ideas tab. Turns Google Trends signals into on-brand
// content ideas per brand, each carrying an "insight" (the signal that makes
// it timely). Two modes, both always available:
//   AI mode      Gemini reads the brand brief + signals and writes ideas
//                (needs GEMINI_API_KEY).
//   Offline mode evergreen ideas (evergreen.mjs) annotated with the best
//                matching live signal; no AI, still useful and honest.
import { createHash } from "node:crypto";
import { brandById, brandBrief } from "./brands.mjs";
import { evergreenFor } from "./evergreen.mjs";
import { FORMATS, clip, normalizeHashtags } from "./spec.mjs";
import { llmJsonMeta, anyProvider } from "./llm.mjs";

const STOP = new Set(["the", "and", "for", "with", "that", "this", "your", "you", "our", "are", "from", "into", "how", "why", "what", "when", "can", "does", "near", "best", "top", "new", "free", "online", "nigeria", "nigerian", "tips", "tip", "ways", "way", "about", "have", "has", "not", "all", "any", "who", "one", "get", "make", "use", "its"]);
const tokens = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const norm = (s) => tokens(s).join(" ");
export const ideaId = (brand, title) => `${brand}-${createHash("sha1").update(norm(title) || String(title)).digest("hex").slice(0, 10)}`;

/** The live signal that best matches an idea, or null. Pillar agreement counts as a match for related-query seeds. */
export function matchSignal(idea, signals = []) {
  const titleSet = new Set(tokens(`${idea.title} ${idea.hook || ""}`));
  const bodySet = new Set(tokens((idea.points || []).join(" ")));
  let best = null, bestScore = 0;
  for (const s of signals) {
    const st = [...new Set(tokens(`${s.query} ${s.seed || ""}`))];
    const inTitle = st.filter((w) => titleSet.has(w)).length;
    const inBody = st.filter((w) => !titleSet.has(w) && bodySet.has(w)).length;
    const pillarHit = s.pillar && s.pillar === idea.pillar ? 1 : 0;
    const weight = inTitle * 2 + inBody; // words in the headline matter more than words in the tips
    const score = weight * 3 + pillarHit + s.spark / 200;
    if ((weight > 0 || pillarHit) && score > bestScore) {
      best = { ...s, matchStrength: weight >= 3 ? 1 : weight === 2 ? 0.8 : weight === 1 ? 0.5 : 0.4 };
      bestScore = score;
    }
  }
  return best;
}

const insightOf = (sig, why) => sig
  ? { signal: sig.insight, query: sig.query, source: sig.source, geo: sig.geo, breakout: !!sig.breakout, link: sig.link || null, why: why || `People are searching for “${sig.query}” right now` }
  : { signal: "Evergreen topic", query: null, source: "Evergreen bank", geo: null, breakout: false, link: null, why: why || "Always useful to this audience" };

function fromEvergreen(brand, e, signals, now) {
  const sig = matchSignal(e, signals);
  return {
    id: ideaId(brand, e.title), brand, title: e.title, hook: e.hook, pillar: e.pillar, format: e.format, angle: "",
    points: e.points, takeaway: e.takeaway, source: sig ? "trend" : "evergreen",
    spark: Math.min(99, 38 + (sig ? Math.round(sig.spark * 0.55 * sig.matchStrength) : 0)),
    insight: insightOf(sig), status: "new", createdAt: new Date(now).toISOString(), usedAt: null,
  };
}

/** Offline ideas: every evergreen idea, annotated with the best live signal, hottest first. */
export function offlineIdeas(brand, signals, now = Date.now()) {
  return evergreenFor(brand).map((e) => fromEvergreen(brand, e, signals, now)).sort((a, b) => b.spark - a.spark);
}

function aiPrompt(b, signals, existing, count) {
  const sigLines = signals.slice(0, 24).map((s, i) => `${i + 1}. "${s.query}", ${s.insight} (strength ${s.spark}/100${s.pillar ? `, topic: ${s.pillar}` : ""})`).join("\n") || "(no live signals right now: use evergreen topics)";
  const evergreen = evergreenFor(b.id).map((e) => `- ${e.title} [${e.pillar}]`).join("\n");
  return `${brandBrief(b)}

You plan Facebook and Instagram content for this brand. Below are LIVE Google Trends signals (Nigeria and US) plus the brand's evergreen topics. Turn the best signals into post ideas that this brand's audience would genuinely find useful, and top up with evergreen ideas.

LIVE SIGNALS:
${sigLines}

EVERGREEN TOPICS (may be reused or adapted):
${evergreen}

ALREADY USED OR PLANNED (do not repeat or closely imitate):
${existing.slice(0, 40).map((t) => `- ${t}`).join("\n") || "(none)"}

Write exactly ${count} ideas. Rules:
- Each idea must be useful to the audience and fit one content pillar of this brand. Never newsjack tragedy, crime, politics, religion or celebrity gossip; skip any signal that needs it.
- Only make claims about the business from the brand facts. Never invent statistics, prices, customers or results. No tax/legal advice stated as fact.
- Mix formats: about 45% "image" (one punchy tip, myth-vs-fact, or question), 25% "carousel" (a 4-5 point tip list), 30% "reel" (a 20-30 second tip video).
- At least half should be tied to a LIVE SIGNAL (copy the signal text exactly into "trendQuery"); the rest are evergreen ("trendQuery": "").
- "points": 1 point for an image idea; 3-5 short, concrete, true points for carousel and reel ideas (each under 70 characters).
- "hook": a scroll-stopping first line (under 90 characters). "takeaway": one short closing line.
- "why": one sentence on why it is timely or useful now.
Return ONLY JSON: [{"title": "...", "hook": "...", "pillar": "<one pillar id>", "format": "image|carousel|reel", "points": ["..."], "takeaway": "...", "trendQuery": "...", "why": "..."}]`;
}

/** Validate Gemini's ideas into idea objects (drops anything unusable). */
export function parseAiIdeas(arr, brand, signals, now = Date.now()) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const out = [], seen = new Set();
  for (const r of Array.isArray(arr) ? arr : []) {
    if (!r || typeof r !== "object") continue;
    const title = clip(r.title, 90), hook = clip(r.hook, 100);
    if (!title || !hook) continue;
    const pillar = b.pillars.some((p) => p.id === r.pillar) ? r.pillar : null;
    if (!pillar) continue;
    const format = FORMATS.includes(r.format) ? r.format : "image";
    const points = (Array.isArray(r.points) ? r.points : []).map((p) => clip(p, 80)).filter(Boolean).slice(0, 5);
    if (format !== "image" && points.length < 3) continue; // carousel/reel need real tips to be worth posting
    const id = ideaId(b.id, title);
    if (seen.has(id)) continue; seen.add(id);
    const sig = r.trendQuery ? signals.find((s) => norm(s.query) === norm(r.trendQuery)) || signals.find((s) => norm(s.query).includes(norm(r.trendQuery))) : null;
    out.push({
      id, brand: b.id, title, hook, pillar, format, angle: "", points: points.length ? points : [hook], takeaway: clip(r.takeaway, 100),
      source: sig ? "trend" : "evergreen", spark: Math.min(99, 40 + (sig ? Math.round(sig.spark * 0.6) : 0)),
      insight: insightOf(sig, clip(r.why, 180)), status: "new", createdAt: new Date(now).toISOString(), usedAt: null,
    });
  }
  return out;
}

/** Build the fresh idea list for one brand. Never throws; `provider` says how it was made. */
export async function buildIdeas(brand, signals, { existing = [], count = 14, now = Date.now(), llm = llmJsonMeta, hasAi = anyProvider } = {}) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const sigs = signals?.candidates || [];
  const taken = existing.map((i) => i.title);
  let ai = [], provider = "offline", error = null;
  if (hasAi()) {
    try {
      const { data, model } = await llm(aiPrompt(b, sigs, taken, count), 0.8);
      ai = parseAiIdeas(data, b, sigs, now);
      provider = `Gemini ${model}`;
      if (!ai.length) error = "Gemini returned no usable ideas; showing evergreen ideas instead";
    } catch (e) { error = String(e.message).slice(0, 240); }
  } else error = "No GEMINI_API_KEY: ideas are evergreen topics annotated with live Google Trends signals";
  const offline = offlineIdeas(b.id, sigs, now);
  const have = new Set(ai.map((i) => i.id));
  // Without AI ideas the whole evergreen bank is offered (the planner needs a deep pool); with AI it only tops up.
  const topUp = offline.filter((i) => !have.has(i.id)).slice(0, ai.length ? Math.max(0, count - ai.length) : offline.length);
  return { ideas: [...ai, ...topUp], provider, error };
}

/** Merge a fresh batch into the stored list: keep used/dismissed for dedupe, refresh new ones, drop stale. */
export function mergeIdeas(existing = [], fresh = [], now = Date.now(), { staleDays = 10, keepDays = 45, max = 90 } = {}) {
  const byId = new Map();
  for (const i of existing) {
    const age = (now - Date.parse(i.createdAt || 0)) / 864e5;
    if (i.status === "new" && age > staleDays) continue;
    if (i.status !== "new" && (now - Date.parse(i.usedAt || i.createdAt || 0)) / 864e5 > keepDays) continue;
    byId.set(i.id, i);
  }
  for (const f of fresh) {
    const prev = byId.get(f.id);
    if (!prev) { byId.set(f.id, f); continue; }
    if (prev.status === "new") byId.set(f.id, { ...f, createdAt: prev.createdAt }); // refresh insight + spark, keep age
  }
  return [...byId.values()].sort((a, b) => (a.status === "new" ? 0 : 1) - (b.status === "new" ? 0 : 1) || b.spark - a.spark).slice(0, max);
}

/**
 * When the pool of new ideas runs low (no AI key, or a quiet week), ideas used
 * more than `days` ago become available again, oldest first, so scheduling can
 * never stall. Dismissed ideas are never recycled.
 */
export function recycleIdeas(ideas, now = Date.now(), { days = 14, want = 12 } = {}) {
  const fresh = ideas.filter((i) => i.status === "new").length;
  if (fresh >= want) return { ideas, recycled: 0 };
  const eligible = ideas.filter((i) => i.status === "used" && now - Date.parse(i.usedAt || 0) > days * 864e5).sort((a, b) => Date.parse(a.usedAt) - Date.parse(b.usedAt)).slice(0, want - fresh).map((i) => i.id);
  const set = new Set(eligible);
  return { ideas: ideas.map((i) => (set.has(i.id) ? { ...i, status: "new", usedAt: null, itemId: null, recycled: (i.recycled || 0) + 1 } : i)), recycled: eligible.length };
}

/** Can this idea be rendered as this format? Image works for any idea; carousel/reel need 3+ points. */
export const ideaSuits = (idea, format) => format === "image" || (idea.points || []).length >= 3;

/** Choose ideas for the day's slots: hottest first, matching format, no repeated pillar back-to-back. */
export function pickIdeas(ideas, formats, { lastPillars = [] } = {}) {
  const pool = ideas.filter((i) => i.status === "new").sort((a, b) => b.spark - a.spark);
  const used = new Set(), picks = [];
  let prev = lastPillars[lastPillars.length - 1] || null;
  for (const fmt of formats) {
    const ok = (i) => !used.has(i.id) && ideaSuits(i, fmt);
    const exact = pool.find((i) => ok(i) && i.format === fmt && i.pillar !== prev) || pool.find((i) => ok(i) && i.format === fmt)
      || pool.find((i) => ok(i) && i.pillar !== prev) || pool.find(ok) || null;
    if (exact) { used.add(exact.id); prev = exact.pillar; }
    picks.push(exact);
  }
  return picks;
}

export const ideaHashtags = (idea, brand) => normalizeHashtags([idea.pillar?.replace(/-/g, "")], brand, 6);
