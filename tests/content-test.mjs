// brands, spec repair, evergreen bank, ideas, signals, no network.
import assert from "node:assert/strict";
import { BRANDS, BRAND_IDS, brandSettings, brandEnv, brandStatus, pickPillar, pillarOf, brandBrief, WINDOWS, facebookReady, instagramReady } from "../netlify/lib/brands.mjs";
import { validateContent, fallbackContent, buildCaptions, normalizeHashtags, clip, FORMATS } from "../netlify/lib/spec.mjs";
import { EVERGREEN } from "../netlify/lib/evergreen.mjs";
import { buildIdeas, parseAiIdeas, mergeIdeas, pickIdeas, matchSignal, ideaId, ideaSuits, recycleIdeas } from "../netlify/lib/ideas.mjs";
import { collectSignals, parseRss, rejectReason, relevance, summariseInsights } from "../netlify/lib/signals.mjs";

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };

await ok("two brands, each with pillars, facts, theme, trend seeds and a unique env prefix", () => {
  assert.deepEqual(BRAND_IDS, ["kleanledger", "zeecomedia"]);
  assert.equal(new Set(Object.values(BRANDS).map((b) => b.envPrefix)).size, 2);
  for (const b of Object.values(BRANDS)) {
    assert.ok(b.pillars.length >= 6 && b.pillars.every((p) => p.weight > 0 && p.guidance.length > 20), b.id);
    assert.ok(b.trendSeeds.length >= 6 && b.trendSeeds.every((s) => b.pillars.some((p) => p.id === s.pillar)), `${b.id} seeds reference real pillars`);
    assert.ok(b.facts.length >= 3 && b.avoid.length >= 4 && b.keywords.length >= 15 && b.hashtags.length >= 5, b.id);
    assert.match(b.theme.accent, /^#[0-9a-f]{6}$/i);
    assert.ok(/invented|invent/i.test(b.avoid.join(" ")), `${b.id} forbids invented claims`);
    assert.ok(brandBrief(b).includes(b.name) && brandBrief(b).includes("Never:"));
  }
  assert.match(BRANDS.kleanledger.positioning, /invoic/i); assert.match(BRANDS.zeecomedia.positioning, /web development/i);
  assert.equal(WINDOWS.length, 5);
});

await ok("per-brand env: tokens map to the generic FB_/IG_ names, no cross-brand leakage", () => {
  const env = { KL_FB_PAGE_ID: "111", KL_FB_PAGE_ACCESS_TOKEN: "kl_tok", KL_IG_USER_ID: "1784", ZC_FB_PAGE_ID: "222", ZC_FB_PAGE_ACCESS_TOKEN: "zc_tok", ZC_IG_ACCESS_TOKEN: "zc_ig", ZC_IG_USER_ID: "9999" };
  const kl = brandEnv("kleanledger", env), zc = brandEnv("zeecomedia", env);
  assert.equal(kl.FB_PAGE_ID, "111"); assert.equal(kl.FB_PAGE_ACCESS_TOKEN, "kl_tok"); assert.equal(kl.IG_ACCESS_TOKEN, "kl_tok", "IG falls back to the Page token");
  assert.equal(zc.FB_PAGE_ID, "222"); assert.equal(zc.IG_ACCESS_TOKEN, "zc_ig"); assert.equal(zc.IG_USER_ID, "9999");
  assert.ok(facebookReady("kleanledger", env) && instagramReady("kleanledger", env));
  assert.ok(!facebookReady("kleanledger", {}) && !instagramReady("zeecomedia", { ZC_FB_PAGE_ACCESS_TOKEN: "x" }), "IG needs its own id");
  const st = brandStatus("kleanledger", { KL_FB_PAGE_ID: "1", KL_FB_PAGE_ACCESS_TOKEN: "secret" });
  assert.ok(!JSON.stringify(st).includes("secret"), "status never leaks a token");
  assert.deepEqual(st.missing, ["KL_IG_USER_ID"]);
});

await ok("settings: 4-5 posts/day clamped, reels 0-2, platforms, accent override, auto/review", () => {
  assert.equal(brandSettings("kleanledger", {}).postsPerDay, 5);
  assert.equal(brandSettings("kleanledger", { KL_POSTS_PER_DAY: "4" }).postsPerDay, 4);
  assert.equal(brandSettings("kleanledger", { KL_POSTS_PER_DAY: "9" }).postsPerDay, 5);
  assert.equal(brandSettings("kleanledger", { KL_POSTS_PER_DAY: "1" }).postsPerDay, 4);
  assert.equal(brandSettings("zeecomedia", { ZC_REELS_PER_DAY: "2" }).reelsPerDay, 2);
  assert.equal(brandSettings("zeecomedia", { ZC_REELS_PER_DAY: "7" }).reelsPerDay, 2);
  assert.equal(brandSettings("zeecomedia", { ZC_REELS_PER_DAY: "0" }).reelsPerDay, 0);
  assert.deepEqual(brandSettings("zeecomedia", { ZC_PLATFORMS: "instagram, bogus" }).platforms, ["instagram"]);
  assert.equal(brandSettings("zeecomedia", { ZC_ACCENT: "#ff0000" }).theme.accent, "#ff0000");
  assert.notEqual(brandSettings("zeecomedia", { ZC_ACCENT: "red" }).theme.accent, "red");
  assert.equal(brandSettings("zeecomedia", {}).auto, true); assert.equal(brandSettings("zeecomedia", { ZC_AUTO: "off" }).auto, false);
  assert.equal(brandSettings("zeecomedia", { ZC_REVIEW: "on" }).review, true);
  const rnd = (() => { let i = 0; return () => [0.01, 0.99, 0.5][i++ % 3]; })();
  assert.ok(pickPillar("kleanledger", rnd).id && pickPillar("kleanledger", () => 0.5, ["get-paid-faster"]).id !== "get-paid-faster");
  assert.equal(pillarOf("zeecomedia", "ai-video").label, "AI video for business");
});

await ok("evergreen bank: every idea valid for its brand, with tips and safe wording", () => {
  for (const id of BRAND_IDS) {
    const list = EVERGREEN[id], b = BRANDS[id];
    assert.ok(list.length >= 20, id);
    assert.equal(new Set(list.map((e) => e.title)).size, list.length, "unique titles");
    for (const e of list) {
      assert.ok(b.pillars.some((p) => p.id === e.pillar), `${id}: ${e.title} pillar`);
      assert.ok(FORMATS.includes(e.format) && e.points.length >= 1 && e.hook, e.title);
      if (e.format !== "image") assert.ok(e.points.length >= 3, `${e.title}: carousel/reel needs 3+ points`);
      assert.doesNotMatch(JSON.stringify(e), /guarantee|100%|get rich/i, e.title);
    }
    assert.deepEqual([...new Set(list.map((e) => e.format))].sort(), ["carousel", "image", "reel"]);
  }
  assert.match(JSON.stringify(EVERGREEN.kleanledger), /₦8,000/);
  assert.match(JSON.stringify(EVERGREEN.zeecomedia), /zeecomedia\.net\/whatsapp/);
});

await ok("validateContent repairs anything into a renderable spec", () => {
  const idea = EVERGREEN.kleanledger[0];
  const car = validateContent({}, { brand: "kleanledger", format: "carousel", idea });
  assert.equal(car.format, "carousel"); assert.ok(car.slides.length >= 5 && car.slides.length <= 7, car.slides.length);
  assert.equal(car.slides[0].kind, "cover"); assert.equal(car.slides.at(-1).kind, "cta");
  assert.deepEqual(car.slides.filter((s) => s.kind === "point").map((s) => s.num), [1, 2, 3, 4, 5]);
  assert.ok(car.slides.every((s) => s.photoQuery) && car.hashtags.length >= 3 && car.caption.length > 20);
  const img = validateContent({ slides: [{ kind: "cover", headline: "x".repeat(300), body: "y ".repeat(200) }, { headline: "second" }] }, { brand: "zeecomedia", format: "image" });
  assert.equal(img.slides.length, 1); assert.equal(img.slides[0].kind, "point"); assert.ok(img.slides[0].headline.length <= 72 && img.slides[0].body.length <= 180);
  const reel = validateContent({ scenes: [{ narration: "word ".repeat(80) }, { narration: "two" }] }, { brand: "kleanledger", format: "reel" });
  assert.equal(reel.scenes[0].kind, "hook"); assert.equal(reel.scenes.at(-1).kind, "cta");
  assert.ok(reel.scenes[0].narration.split(" ").length <= 30);
  assert.ok(reel.scenes.every((s) => s.narration && s.headline));
  const junk = validateContent("garbage", { brand: "zeecomedia", format: "nonsense" });
  assert.equal(junk.format, "image"); assert.equal(junk.slides.length, 1);
  assert.throws(() => validateContent({}, { brand: "nope" }), /unknown brand/);
  assert.equal(clip("hello world again", 11), "hello world"); assert.equal(clip("abc", 10), "abc");
  assert.deepEqual(normalizeHashtags(["#Hello World", "ab", "KleanLedger"], "kleanledger", 4), ["helloworld", "kleanledger", "invoicing", "smallbusinessnigeria"]);
});

await ok("fallback writer builds real content from tips for each format", () => {
  const e = EVERGREEN.zeecomedia.find((x) => x.format === "reel");
  const r = fallbackContent("zeecomedia", e, "reel");
  assert.equal(r.scenes[0].kind, "hook"); assert.equal(r.scenes.at(-1).kind, "cta"); assert.ok(r.scenes.length >= 4);
  const myth = fallbackContent("kleanledger", EVERGREEN.kleanledger.find((x) => /^Myth/.test(x.points[0])), "image");
  assert.equal(myth.slides[0].kind, "myth"); assert.equal(myth.slides[0].items.length, 2);
  const caps = buildCaptions("kleanledger", validateContent({}, { brand: "kleanledger", format: "image", idea: EVERGREEN.kleanledger[1] }));
  assert.match(caps.facebook, /https:\/\/kleanledger\.com/); assert.doesNotMatch(caps.instagram, /https?:\/\//); assert.match(caps.instagram, /link in bio/);
  assert.ok(caps.instagram.length <= 2200 && caps.facebook.includes("#"));
});

await ok("signals: RSS parsing, rejection of tragedy/politics, brand relevance, resilient collection", async () => {
  const rss = `<rss><channel><item><title><![CDATA[Invoice fraud rises among SMEs - Techcabal]]></title><link>https://x.test/a</link><pubDate>Wed, 23 Dec 2026 08:00:00 GMT</pubDate><description>&lt;b&gt;Small&lt;/b&gt; business owners</description></item></channel></rss>`;
  const [it] = parseRss(rss, { kind: "news" });
  assert.equal(it.title, "Invoice fraud rises among SMEs"); assert.equal(it.publisher, "Techcabal"); assert.equal(it.description, "Small business owners");
  const trends = parseRss(`<rss xmlns:ht="x"><channel><item><title>invoice generator</title><ht:approx_traffic>2,000+</ht:approx_traffic><ht:news_item_title>New tool</ht:news_item_title></item></channel></rss>`, { kind: "trends" });
  assert.equal(trends[0].trafficNum, 2000); assert.equal(trends[0].context, "New tool");
  assert.equal(rejectReason("Gunmen kill traders in market attack"), "tragedy/crime"); assert.equal(rejectReason("INEC announces election date"), "politics");
  assert.equal(rejectReason("Pastor sermon goes viral"), "religion"); assert.equal(rejectReason("Instagram adds a Reels template"), null);
  assert.ok(relevance("kleanledger", "late payment and cash flow for freelancers") >= 3);
  assert.equal(relevance("zeecomedia", "football transfer news"), 0);
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (url.includes("geo=NG")) return { ok: true, text: async () => `<rss xmlns:ht="x"><channel><item><title>invoice generator</title><ht:approx_traffic>5,000+</ht:approx_traffic></item><item><title>Man killed in robbery</title></item><item><title>football scores</title></item></channel></rss>` };
    if (url.includes("news.google.com")) return { ok: true, text: async () => rss };
    throw new Error("network down");
  };
  const rising = async () => ({ rows: [{ query: "late payment letter", kind: "rising", breakout: true, value: 3000, geo: "NG", seed: "late payment", pillar: "get-paid-faster" }], blocked: false, provider: "test" });
  const out = await collectSignals("kleanledger", { fetchFn, rising });
  const q = out.candidates.map((c) => c.query);
  assert.ok(q.includes("late payment letter") && q.includes("invoice generator") && q.includes("Invoice fraud rises among SMEs"));
  assert.ok(!q.includes("Man killed in robbery") && !q.includes("football scores"), "tragedy and off-topic trends are dropped");
  assert.ok(out.sources.some((s) => !s.ok) && out.anyLive, "a failing source is reported, others still work");
  assert.ok(out.candidates.every((c, i, a) => !i || a[i - 1].spark >= c.spark), "ranked by spark");
  const dead = await collectSignals("zeecomedia", { fetchFn: async () => { throw new Error("offline"); }, rising: async () => { throw new Error("boom"); } });
  assert.equal(dead.candidates.length, 0); assert.equal(dead.anyLive, false); assert.ok(dead.sources.every((s) => !s.ok));
  const ins = summariseInsights(out); assert.ok(ins.rising.length && ins.trendingNow.length && ins.news.length);
});

await ok("ideas: offline mode annotates evergreen with matching signals; AI mode validates Gemini output", async () => {
  const sigs = [{ query: "invoice generator", kind: "rising", breakout: true, spark: 100, geo: "NG", seed: "invoice", pillar: "invoicing-basics", source: "GT", insight: "Breakout search related to invoice in Nigeria" }];
  const off = await buildIdeas("kleanledger", { candidates: sigs }, { hasAi: () => false });
  assert.equal(off.provider, "offline"); assert.match(off.error, /No GEMINI_API_KEY/);
  assert.ok(off.ideas.length >= 14 && off.ideas[0].spark > off.ideas.at(-1).spark);
  assert.equal(off.ideas[0].source, "trend"); assert.equal(off.ideas[0].insight.query, "invoice generator");
  assert.ok(off.ideas.some((i) => i.insight.signal === "Evergreen topic" && i.source === "evergreen"), "ideas with no matching signal stay labelled evergreen");
  assert.ok(off.ideas.at(-1).spark <= off.ideas[0].spark);
  assert.equal(matchSignal({ title: "Football today", pillar: "x", points: [] }, sigs), null);
  const good = { title: "Why your invoice gets ignored", hook: "Ever sent an invoice that got ignored?", pillar: "get-paid-faster", format: "carousel", points: ["Unclear due date", "No payment details", "Sent too late"], takeaway: "Fix it.", trendQuery: "invoice generator", why: "People search for invoice tools" };
  const parsed = parseAiIdeas([good, { ...good, title: "Bad pillar", pillar: "nope" }, { ...good, title: "Thin carousel", points: ["one"] }, { ...good }, "junk", null], "kleanledger", sigs);
  assert.equal(parsed.length, 1, "drops bad pillar, thin carousel, duplicates and junk");
  assert.equal(parsed[0].source, "trend"); assert.equal(parsed[0].insight.why, "People search for invoice tools"); assert.ok(parsed[0].spark > 60);
  const ai = await buildIdeas("kleanledger", { candidates: sigs }, { hasAi: () => true, llm: async () => ({ model: "m", data: [good] }), count: 10 });
  assert.match(ai.provider, /Gemini/); assert.equal(ai.ideas[0].title, good.title); assert.equal(ai.ideas.length, 10, "topped up with evergreen");
  const failing = await buildIdeas("zeecomedia", { candidates: [] }, { hasAi: () => true, llm: async () => { throw new Error("quota"); } });
  assert.equal(failing.provider, "offline"); assert.match(failing.error, /quota/); assert.ok(failing.ideas.length >= 14);
});

await ok("ideas: merge keeps used history, drops stale; picking matches slot formats", async () => {
  const now = Date.parse("2026-12-24T10:00:00Z"), day = 864e5, iso = (d) => new Date(now - d * day).toISOString();
  const mk = (t, o = {}) => ({ id: ideaId("kleanledger", t), brand: "kleanledger", title: t, pillar: "get-paid-faster", format: "image", points: ["a", "b", "c"], spark: 50, status: "new", createdAt: iso(1), ...o });
  const merged = mergeIdeas([mk("Old new", { createdAt: iso(20) }), mk("Used one", { status: "used", usedAt: iso(3) }), mk("Ancient used", { status: "used", usedAt: iso(80), createdAt: iso(80) }), mk("Keep me", { spark: 40 })], [mk("Keep me", { spark: 77 }), mk("Used one", { spark: 99 }), mk("Fresh", { spark: 60 })], now);
  const by = Object.fromEntries(merged.map((i) => [i.title, i]));
  assert.ok(!by["Old new"] && !by["Ancient used"]); assert.equal(by["Used one"].status, "used", "fresh batch never resurrects a used idea");
  assert.equal(by["Keep me"].spark, 77); assert.equal(merged[0].status, "new");
  const pool = [mk("img1", { spark: 90 }), mk("rl1", { format: "reel", spark: 80, pillar: "cash-flow" }), mk("car1", { format: "carousel", spark: 70, pillar: "sme-finance" }), mk("img2", { spark: 60, points: ["one"], pillar: "engage" })];
  const picks = pickIdeas(pool, ["image", "reel", "carousel", "image"]);
  assert.deepEqual(picks.map((p) => p?.title), ["img1", "rl1", "car1", "img2"]);
  assert.ok(ideaSuits(pool[0], "reel") && !ideaSuits(pool[3], "reel"));
  assert.equal(pickIdeas([], ["image"])[0], null);
});

await ok("recycling: ideas used 14+ days ago return when the pool runs low; dismissed ones never do", () => {
  const now = Date.parse("2026-12-24T10:00:00Z"), D = 864e5, mk = (id, st, ageDays) => ({ id, status: st, usedAt: new Date(now - ageDays * D).toISOString(), createdAt: new Date(now - 60 * D).toISOString(), spark: 40 });
  const pool = [mk("a", "used", 30), mk("b", "used", 20), mk("c", "used", 3), mk("d", "dismissed", 40), ...Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, status: "new", spark: 50 }))];
  const r = recycleIdeas(pool, now, { days: 14, want: 7 });
  assert.equal(r.recycled, 2); const by = Object.fromEntries(r.ideas.map((i) => [i.id, i]));
  assert.equal(by.a.status, "new"); assert.equal(by.a.recycled, 1); assert.equal(by.b.status, "new");
  assert.equal(by.c.status, "used", "too recent"); assert.equal(by.d.status, "dismissed", "dismissed is never recycled");
  assert.equal(recycleIdeas(pool, now, { want: 5 }).recycled, 0, "pool already big enough");
});

console.log(`\ncontent-test: ${n} passed`);
