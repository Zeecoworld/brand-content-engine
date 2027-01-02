// spec.mjs, the content spec every post is built from (pure, shared by the
// Netlify functions and the render worker). Gemini writes a spec; this file
// validates and repairs it (garbage in, renderable out), and also builds a
// deterministic spec from an idea's tips when no AI key is available.
//
//   image    -> spec.slides = [1 slide]          rendered to 1 JPEG (4:5)
//   carousel -> spec.slides = [5-7 slides]       rendered to 5-7 JPEGs
//   reel     -> spec.scenes = [4-7 scenes]       rendered to 1 MP4 (9:16) with voiceover
import { brandById } from "./brands.mjs";

export const FORMATS = ["image", "carousel", "reel"];
export const SLIDE_KINDS = ["cover", "point", "steps", "stat", "myth", "quote", "cta"];
export const SCENE_KINDS = ["hook", "point", "steps", "stat", "cta"];
export const IMAGE_SIZE = { w: 1080, h: 1350 }; // 4:5, fits the Facebook and Instagram feeds
export const REEL_SIZE = { w: 720, h: 1280 };   // 9:16

const PILLAR_PHOTO = {
  "invoicing-basics": "invoice paperwork desk", "get-paid-faster": "mobile payment small business", "cash-flow": "calculator business finance",
  "sme-finance": "shop owner receipts", product: "laptop invoice dashboard", engage: "small business owner smiling",
  "web-tips": "website design laptop", "seo-visibility": "search google map phone", "social-marketing": "social media phone content",
  "ai-video": "video creator smartphone", "founder-mistakes": "business owner thinking laptop", offer: "creative team meeting",
};

const squash = (s) => String(s ?? "").replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2").replace(/\s*[–—]\s*/g, ", ").replace(/\s+/g, " ").trim();
/** Clip to n characters at a word boundary (no mid-word cuts), dropping trailing punctuation. */
export function clip(s, n) {
  const t = squash(s);
  if (t.length <= n) return t;
  const cut = t.slice(0, n + 1);
  const at = cut.lastIndexOf(" ");
  return (at > n * 0.5 ? cut.slice(0, at) : t.slice(0, n)).replace(/[\s,;:–—-]+$/, "");
}
export const words = (s) => squash(s).split(" ").filter(Boolean);
const clipWords = (s, n) => { const w = words(s); return w.length <= n ? squash(s) : w.slice(0, n).join(" ").replace(/[,;:–—-]+$/, ""); };
const pick = (v, list, d) => (list.includes(v) ? v : d);

export const normalizeHashtags = (arr, brand, max = 8) => {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const clean = (x) => String(x ?? "").replace(/^#+/, "").replace(/[^A-Za-z0-9_]/g, "").toLowerCase();
  const out = [];
  for (const h of [...(Array.isArray(arr) ? arr : String(arr || "").split(/[\s,]+/)), ...(b ? b.hashtags : [])]) {
    const c = clean(h);
    if (c.length >= 3 && c.length <= 30 && !out.includes(c)) out.push(c);
    if (out.length >= max) break;
  }
  return out;
};

export function photoQueryFor(brand, pillar, text = "") {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  return PILLAR_PHOTO[pillar] || b.stockFallbackQuery;
}

function normSlide(s, i, ctx) {
  s = s && typeof s === "object" ? s : { headline: s };
  const items = (Array.isArray(s.items) ? s.items : []).map((x) => clip(x, 72)).filter(Boolean).slice(0, 5);
  const stat = s.stat && typeof s.stat === "object" && s.stat.value ? { value: clip(s.stat.value, 14), label: clip(s.stat.label, 60) } : null;
  return {
    kind: pick(s.kind, SLIDE_KINDS, i === 0 && ctx.format === "carousel" ? "cover" : "point"),
    num: Number.isFinite(Number(s.num)) && Number(s.num) > 0 ? Math.floor(Number(s.num)) : null,
    headline: clip(s.headline || s.title || s.text || "", 72),
    body: clip(s.body || s.sub || "", 180),
    items, stat,
    meme: s.meme?.no && s.meme?.yes ? { no: clip(s.meme.no, 80), yes: clip(s.meme.yes, 80) } : /^myth/i.test(items[0] || "") && items[1] ? { no: items[0], yes: items[1] } : null,
    photoQuery: s.photoQuery ? clip(s.photoQuery, 60) : null,
  };
}
function normScene(s, i, ctx) {
  s = s && typeof s === "object" ? s : { narration: s };
  const kind = pick(s.kind, SCENE_KINDS, i === 0 ? "hook" : "point");
  const narration = clipWords(s.narration || s.voiceover || s.text || s.headline || "", 30);
  return {
    kind, narration,
    headline: clip(s.headline || narration, 58),
    sub: clip(s.sub || s.body || "", 100),
    items: (Array.isArray(s.items) ? s.items : []).map((x) => clip(x, 60)).filter(Boolean).slice(0, 4),
    stat: s.stat && typeof s.stat === "object" && s.stat.value ? { value: clip(s.stat.value, 14), label: clip(s.stat.label, 50) } : null,
    photoQuery: s.photoQuery ? clip(s.photoQuery, 60) : null,
  };
}

const ctaSlide = (b) => ({ kind: "cta", num: null, headline: clip(ctaVerb(b), 60), body: "Save this post and share it with someone who needs it.", items: [], stat: null, photoQuery: null });
const ctaScene = (b) => ({ kind: "cta", narration: `${b.cta.primary}.`, headline: clip(ctaVerb(b), 58), sub: b.site, items: [], stat: null, photoQuery: null });

/**
 * Validate + repair a spec. `raw` can be anything (a Gemini reply, {}, null).
 * Returns a complete, renderable spec plus `warnings` describing repairs.
 */
export function validateContent(raw, { brand, format, idea = {} } = {}) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  if (!b) throw new Error("validateContent: unknown brand");
  const fmt = pick(format || raw?.format, FORMATS, "image");
  raw = raw && typeof raw === "object" ? raw : {};
  const warnings = [];
  const ctx = { format: fmt };
  const pillar = b.pillars.some((p) => p.id === (raw.pillar || idea.pillar)) ? (raw.pillar || idea.pillar) : b.pillars[0].id;
  const title = clip(raw.title || idea.title || "", 90) || `${b.name} tip`;
  const spec = { brand: b.id, format: fmt, pillar, title, hook: clip(raw.hook || idea.hook || "", 110) };
  let fbCache = null;
  const fb = () => (fbCache ||= fallbackContent(b, { ...idea, pillar, title: idea.title || title }, fmt));

  if (fmt === "reel") {
    let scenes = (Array.isArray(raw.scenes) ? raw.scenes : []).map((s, i) => normScene(s, i, ctx)).filter((s) => s.narration);
    if (!scenes.length) { warnings.push("no scenes: built from the idea"); scenes = fb().scenes; }
    scenes = scenes.slice(0, 7);
    scenes[0].kind = "hook";
    if (scenes[scenes.length - 1].kind !== "cta") {
      if (scenes.length >= 7) scenes.pop();
      scenes.push(ctaScene(b)); warnings.push("added closing call to action");
    }
    if (scenes.length < 4) warnings.push("reel has fewer than 4 scenes");
    for (const s of scenes) if (!s.photoQuery) s.photoQuery = photoQueryFor(b, pillar);
    spec.scenes = scenes;
    const c = raw.compare;
    spec.compare = c?.bad && c?.good ? { bad: clip(c.bad, 50), good: clip(c.good, 50) } : null;
  } else {
    let slides = (Array.isArray(raw.slides) ? raw.slides : []).map((s, i) => normSlide(s, i, ctx)).filter((s) => s.headline);
    if (!slides.length) { warnings.push("no slides: built from the idea"); slides = fb().slides; }
    if (fmt === "image") {
      slides = slides.slice(0, 1);
      if (slides[0].kind === "cover" || slides[0].kind === "cta") slides[0].kind = "point";
    } else {
      slides = slides.slice(0, 7);
      slides[0].kind = "cover";
      if (slides[slides.length - 1].kind !== "cta") {
        if (slides.length >= 7) slides.pop();
        slides.push(ctaSlide(b)); warnings.push("added closing call to action");
      }
      if (slides.length < 4) warnings.push("carousel has fewer than 4 slides");
      let n = 0;
      for (const s of slides) if (s.kind === "point" && !s.num) s.num = ++n;
    }
    for (const s of slides) if (!s.photoQuery) s.photoQuery = photoQueryFor(b, pillar);
    spec.slides = slides;
  }

  spec.caption = clip(raw.caption || (idea.points ? fb().caption : "") || idea.hook || title, 1500);
  spec.hashtags = normalizeHashtags(raw.hashtags, b);
  spec.altText = clip(fmt === "reel" ? spec.scenes.map((s) => s.headline).join(". ") : spec.slides.map((s) => [s.headline, s.body].filter(Boolean).join(" ")).join(". "), 400);
  spec.factCheckNote = clip(raw.factCheckNote || "", 400);
  spec.warnings = warnings;
  return spec;
}

/** Deterministic spec from an idea's tips (used when there is no AI key or Gemini fails). */
export function fallbackContent(brand, idea = {}, format = "image") {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const pillar = idea.pillar || b.pillars[0].id;
  const points = (Array.isArray(idea.points) && idea.points.length ? idea.points : [idea.title || `${b.name} tip`]).map(squash).filter(Boolean);
  const hook = squash(idea.hook || idea.title);
  const takeaway = squash(idea.takeaway || "");
  const pq = photoQueryFor(b, pillar);
  const title = clip(idea.title || hook, 90);
  if (format === "reel") {
    const scenes = [{ kind: "hook", narration: clipWords(hook, 18), headline: clip(hook, 58), sub: "", items: [], stat: null, photoQuery: pq }];
    for (const p of points.slice(0, 4)) scenes.push({ kind: "point", narration: clipWords(p, 26), headline: clip(p, 58), sub: "", items: [], stat: null, photoQuery: pq });
    scenes.push({ kind: "cta", narration: clipWords(`${takeaway ? takeaway + " " : ""}${b.cta.primary}.`, 28), headline: clip(ctaVerb(b), 58), sub: b.site, items: [], stat: null, photoQuery: pq });
    return { title, scenes, caption: clip([hook, takeaway, b.cta.soft].filter(Boolean).join(" "), 600) };
  }
  if (format === "carousel") {
    const slides = [{ kind: "cover", num: null, headline: clip(title, 72), body: clip(hook, 120), items: [], stat: null, photoQuery: pq }];
    points.slice(0, 5).forEach((p, i) => slides.push({ kind: "point", num: i + 1, headline: clip(p, 72), body: "", items: [], stat: null, photoQuery: pq }));
    slides.push({ ...ctaSlide(b), body: clip(takeaway || "Save this post and share it with someone who needs it.", 120) });
    return { title, slides, caption: clip([hook, `Swipe through for ${Math.min(points.length, 5)} quick tips.`, takeaway, b.cta.soft].filter(Boolean).join(" "), 600) };
  }
  const myth = /^myth/i.test(points[0] || "");
  const slide = myth
    ? { kind: "myth", num: null, headline: clip(hook || "Myth or fact?", 60), body: "", items: points.slice(0, 2).map((p) => clip(p, 72)), stat: null, photoQuery: pq }
    : { kind: "point", num: null, headline: clip(hook || title, 72), body: clip(points.join(" "), 180), items: [], stat: null, photoQuery: pq };
  return { title, slides: [slide], caption: clip([hook, points.join(" "), takeaway].filter(Boolean).join(" "), 600) };
}

/** Final per-platform captions: Facebook carries the link, Instagram says "link in bio". */
export const ctaVerb = (b) => b.cta.primary.replace(/\s+at\s+[\w.-]+\.[a-z]{2,}$/i, "");
export function buildCaptions(brand, spec, settings = {}) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const link = settings.link || b.link;
  const tags = (spec.hashtags || []).map((h) => `#${h}`);
  const body = String(spec.caption || spec.title || "").trim();
  const ig = [body, "", `${ctaVerb(b)} (link in bio).`, "", tags.slice(0, 15).join(" ")].join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 2200);
  const fb = [body, "", `${ctaVerb(b)}: ${link}`, "", tags.slice(0, 5).join(" ")].join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4000);
  return { facebook: fb, instagram: ig };
}
