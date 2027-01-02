// End-to-end orchestration with an in-memory store and fake dispatch/trends: a simulated week.
import assert from "node:assert/strict";
import { createStore, memoryBlobs } from "../netlify/lib/store.mjs";
import { planAll, claimDue, releaseStuckPosting, pruneOld, refreshBrandIdeas, ensureIdeas, effectiveSettings, themeKey } from "../netlify/lib/engine.mjs";
import { dispatchRender } from "../netlify/lib/dispatch.mjs";

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const NOW = Date.parse("2026-12-24T04:00:00Z"); // 05:00 Lagos
const H = 3600000;

await ok("first run: ideas exist instantly (offline), both brands get 5 posts for today and tomorrow, renders dispatched", async () => {
  const store = createStore(memoryBlobs());
  const sent = [];
  const sum = await planAll({ store, dispatch: async (items) => sent.push(...items), now: NOW, env: {} });
  assert.equal(sum.created.length, 20, "2 brands x 5 posts x 2 days");
  const items = await store.listItems();
  for (const brand of ["kleanledger", "zeecomedia"]) for (const date of ["2026-12-24", "2026-12-25"]) {
    const day = items.filter((i) => i.brand === brand && i.slotDate === date);
    assert.equal(day.length, 5, `${brand} ${date}`);
    assert.deepEqual(day.map((i) => i.format).sort(), ["carousel", "image", "image", "image", "reel"]);
  }
  assert.equal(new Set(items.map((i) => `${i.brand}:${i.idea.id}`)).size, 20, "no idea is used twice");
  assert.equal(sum.dispatched.length, 6, "first batch of 6 goes to the renderer"); assert.equal(sent.length, 6);
  assert.ok(sent.every((i) => i.status !== "ready"));
  assert.ok((await store.listItems({ status: "rendering" })).length === 6);
  const doc = await ensureIdeas("kleanledger", store);
  assert.equal(doc.ideas.filter((i) => i.status === "used").length, 10);
  const again = await planAll({ store, dispatch: async () => { throw new Error("must not dispatch when the renderer is full"); }, now: NOW + 60000, env: {} });
  assert.equal(again.created.length, 0, "idempotent"); assert.equal(again.dispatched.length, 0);
});

await ok("a full day: render finishes -> ready -> posted at its time; later items follow", async () => {
  const store = createStore(memoryBlobs());
  const sent = [];
  await planAll({ store, dispatch: async (x) => sent.push(...x), now: NOW, env: {} });
  for (const it of sent) await store.updateItem(it.id, () => ({ status: "ready", spec: { title: "x" }, assets: { images: [{ url: "https://x/1.jpg" }] }, captions: { facebook: "f", instagram: "i" } }));
  const none = await claimDue({ store, now: NOW });
  assert.equal(none.claimed.length, 0, "nothing is due at 05:00");
  const noon = NOW + 8 * H; // 13:00 Lagos
  const c = await claimDue({ store, now: noon });
  assert.ok(c.claimed.length > 0);
  const posting = await store.listItems({ status: "posting" });
  assert.equal(posting.length, c.claimed.length); assert.ok(posting.every((i) => Date.parse(i.scheduledAt) <= noon));
  assert.equal((await claimDue({ store, now: noon })).claimed.length, 0, "a claimed item is never claimed twice");
  const sum2 = await planAll({ store, dispatch: async (x) => sent.push(...x), now: noon, env: {} });
  assert.ok(sum2.dispatched.length > 0, "next batch dispatches once the first is done");
  assert.deepEqual(await releaseStuckPosting({ store, now: noon + 10 * 60000 }), []);
  assert.equal((await releaseStuckPosting({ store, now: noon + 45 * 60000 })).length, posting.length, "a posting that never finished goes back to ready");
});

await ok("failures: stale renders retry then fail; dispatch errors are reported and retried later; far-too-late items are skipped", async () => {
  const store = createStore(memoryBlobs());
  const boom = await planAll({ store, dispatch: async () => { throw new Error("GitHub answered 401"); }, now: NOW, env: {} });
  assert.match(boom.errors[0], /401/); assert.equal(boom.dispatched.length, 0);
  assert.equal((await store.listItems({ status: "planned" })).length, 20, "still planned, will retry on the next tick");
  const ok2 = await planAll({ store, dispatch: async () => {}, now: NOW + 600000, env: {} }); assert.equal(ok2.dispatched.length, 6);
  const later = NOW + 4 * H;
  const rec = await planAll({ store, dispatch: async () => {}, now: later, env: {} });
  assert.equal(rec.recovered.length, 6, "no result for 3+ hours: back to planned");
  const retry = (await store.listItems({ status: "rendering" })).map((i) => i.attempts);
  assert.ok(retry.every((a) => a === 2), "attempt counter increments");
  let t = later;
  for (let i = 0; i < 3; i++) { t += 3 * H; await planAll({ store, dispatch: async () => {}, now: t, env: {} }); }
  assert.ok((await store.listItems({ status: "failed" })).length > 0, "gives up after 3 attempts");
  const one = (await store.listItems({ status: "planned" }))[0];
  await store.updateItem(one.id, () => ({ status: "ready" }));
  const res = await claimDue({ store, now: Date.parse(one.scheduledAt) + 11 * H });
  assert.deepEqual(res.missed, [one.id]); assert.equal((await store.getItem(one.id)).status, "skipped");
});

await ok("per-brand control: pause, 4 posts/day, reels, platforms via saved settings; review mode creates drafts", async () => {
  const store = createStore(memoryBlobs());
  await store.putBrandSettings("kleanledger", { auto: false });
  await store.putBrandSettings("zeecomedia", { postsPerDay: 4, reelsPerDay: 0, platforms: ["instagram"], review: true });
  const sum = await planAll({ store, dispatch: async () => { throw new Error("drafts are never rendered"); }, now: NOW, env: {} });
  assert.deepEqual(sum.paused, ["kleanledger"]);
  const items = await store.listItems();
  assert.ok(items.every((i) => i.brand === "zeecomedia") && items.length === 8, "4 per day x 2 days");
  assert.ok(items.every((i) => i.status === "draft" && i.format !== "reel" && i.platforms.facebook.status === "skipped"));
  assert.equal(sum.dispatched.length, 0);
  const eff = await effectiveSettings("zeecomedia", store, { ZC_POSTS_PER_DAY: "5" });
  assert.equal(eff.postsPerDay, 4, "UI override wins over env"); assert.equal(eff.auto, true);
  await store.putBrandSettings("zeecomedia", { postsPerDay: 9, reelsPerDay: 7, platforms: ["tiktok"] });
  const bad = await effectiveSettings("zeecomedia", store, {}); assert.equal(bad.postsPerDay, 5); assert.deepEqual(bad.platforms, ["facebook", "instagram"]);
});

await ok("ideas refresh stores insights and provider; failed trends never wipe existing ideas; old items are pruned", async () => {
  const store = createStore(memoryBlobs());
  const collect = async () => ({ candidates: [{ query: "invoice generator", kind: "rising", breakout: true, spark: 100, geo: "NG", seed: "invoice", pillar: "invoicing-basics", source: "GT", insight: "Breakout search" }], sources: [{ id: "x", source: "GT", ok: true, count: 1 }], anyLive: true });
  const build = async (b, sig) => ({ ideas: (await import("../netlify/lib/ideas.mjs")).offlineIdeas(b, sig.candidates, NOW), provider: "offline", error: null });
  const doc = await refreshBrandIdeas("kleanledger", store, { now: NOW, collect, build });
  assert.equal(doc.signalCount, 1); assert.ok(doc.ideas.length >= 14 && doc.sources[0].ok); assert.equal(doc.error, null);
  const dead = async () => ({ candidates: [], sources: [{ id: "x", ok: false, count: 0, error: "down" }], anyLive: false });
  const doc2 = await refreshBrandIdeas("kleanledger", store, { now: NOW + H, collect: dead, build });
  assert.ok(doc2.ideas.length >= doc.ideas.length - 1); assert.match(doc2.error, /could not be reached/);
  const s2 = createStore(memoryBlobs());
  const mk = (id, st, d) => ({ id, brand: "kleanledger", status: st, scheduledAt: new Date(NOW - d * 864e5).toISOString() });
  await s2.putItem(mk("old-posted", "posted", 30)); await s2.putItem(mk("new-posted", "posted", 2)); await s2.putItem(mk("old-ready", "ready", 30));
  assert.equal(await pruneOld({ store: s2, now: NOW }), 1); assert.equal(await s2.getItem("old-posted"), null); assert.ok(await s2.getItem("old-ready"));
});

await ok("render dispatch: GitHub payload carries brand theme + link; App token with 401 retry; clear errors", async () => {
  const calls = [];
  const items = [{ id: "kleanledger-2026-12-24-morning", brand: "kleanledger", format: "image", idea: { title: "T" } }, { id: "zeecomedia-2026-12-24-midday", brand: "zeecomedia", format: "reel", idea: { title: "R" } }];
  const f = async (url, init) => { calls.push({ url, init }); return { status: 204, text: async () => "" }; };
  await dispatchRender(items, { fetchFn: f, env: { GITHUB_REPO: "me/engine", GITHUB_TOKEN: "ghp_x", ZC_ACCENT: "#ff0000" } });
  const body = JSON.parse(calls[0].init.body); assert.equal(body.event_type, "render-content");
  const payload = JSON.parse(body.client_payload.payload);
  assert.equal(payload.items.length, 2); assert.equal(payload.items[0].theme.accent, "#5b8cff"); assert.equal(payload.items[1].theme.accent, "#ff0000");
  assert.equal(payload.items[1].link, "https://zeecomedia.net"); assert.equal(calls[0].init.headers.Authorization, "Bearer ghp_x");
  await assert.rejects(dispatchRender(items, { fetchFn: async () => ({ status: 404, text: async () => "Not Found" }), env: { GITHUB_REPO: "me/engine", GITHUB_TOKEN: "x" } }), /installed|Contents: write/);
  await assert.rejects(dispatchRender(items, { fetchFn: f, env: {} }), /GITHUB_REPO/);
  const many = Array.from({ length: 13 }, (_, i) => ({ ...items[0], id: `i${i}` })); calls.length = 0;
  await dispatchRender(many, { fetchFn: f, env: { GITHUB_REPO: "a/b", GITHUB_TOKEN: "x" } }); assert.equal(calls.length, 3, "13 items -> batches of 6");
});

await ok("brand colour change: unposted renders in the old look are redone, current and posted ones are kept", async () => {
  const store = createStore(memoryBlobs());
  const later = new Date(NOW + 3 * H).toISOString();
  const mk = (id, extra) => ({ id, brand: "kleanledger", format: "image", status: "ready", scheduledAt: later, assets: { images: [{ url: "https://x/1.jpg" }] }, idea: { title: "T" }, ...extra });
  await store.putItem(mk("old-look"));
  await store.putItem(mk("current", { themeKey: themeKey("kleanledger", {}) }));
  await store.putItem(mk("posted", { status: "posted" }));
  await store.putItem(mk("due", { scheduledAt: new Date(NOW - H).toISOString() }));
  const sent = [];
  const run = () => planAll({ store, dispatch: async (items) => sent.push(...items.map((i) => i.id)), now: NOW, env: {}, brands: [] });
  assert.deepEqual((await run()).restyled, ["old-look"]);
  assert.deepEqual(sent, ["old-look"]);
  assert.equal((await store.getItem("old-look")).themeKey, themeKey("kleanledger", {}));
  await store.updateItem("old-look", () => ({ status: "ready" }));
  assert.deepEqual((await run()).restyled, [], "redone once only");
});

console.log(`\nengine-test: ${n} passed`);
