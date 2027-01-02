// The scheduler: 4-5 posts/day/brand, random-in-window times, mix, catch-up, idempotence, render/post selection.
import assert from "node:assert/strict";
import { brandSettings, WINDOWS } from "../netlify/lib/brands.mjs";
import { offlineIdeas } from "../netlify/lib/ideas.mjs";
import { createStore, memoryBlobs } from "../netlify/lib/store.mjs";
import * as P from "../netlify/lib/planner.mjs";

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const DATE = "2026-12-24";
const S5 = brandSettings("kleanledger", {}), S4 = brandSettings("zeecomedia", { ZC_POSTS_PER_DAY: "4" });
const ideas = (b) => offlineIdeas(b, []);

await ok("time zones: Lagos is UTC+1, DST-aware elsewhere, round trips", () => {
  assert.equal(P.tzOffsetMs(Date.UTC(2026, 11, 24), "Africa/Lagos"), 3600000);
  assert.equal(P.tzOffsetMs(Date.UTC(2026, 0, 15), "America/New_York"), -5 * 3600000);
  assert.equal(P.tzOffsetMs(Date.UTC(2026, 6, 15), "America/New_York"), -4 * 3600000);
  assert.equal(new Date(P.localToUtcMs(DATE, "07:30", "Africa/Lagos")).toISOString(), "2026-12-24T06:30:00.000Z");
  assert.equal(new Date(P.localToUtcMs("2026-07-04", "09:00", "America/New_York")).toISOString(), "2026-07-04T13:00:00.000Z");
  assert.equal(P.localDate(Date.parse("2026-12-24T23:30:00Z"), "Africa/Lagos"), "2026-12-25", "23:30Z is already tomorrow in Lagos");
  assert.equal(P.addDays("2026-12-31", 1), "2027-01-01");
});

await ok("every day: 5 posts (or 4), one random time inside each window, stable on recompute", () => {
  for (const brand of ["kleanledger", "zeecomedia"]) {
    for (let d = 0; d < 40; d++) {
      const date = P.addDays(DATE, d);
      const slots = P.slotsForDay({ brandId: brand, date, settings: S5 });
      assert.equal(slots.length, 5);
      slots.forEach((s, i) => {
        const w = WINDOWS[i], local = P.hmToMin(s.localTime);
        assert.ok(local >= P.hmToMin(w.from) && local <= P.hmToMin(w.to), `${brand} ${date} ${w.id} ${s.localTime}`);
        const back = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(s.scheduledMs));
        assert.equal(back, s.localTime, "UTC instant converts back to the planned local time");
      });
      assert.deepEqual(slots, P.slotsForDay({ brandId: brand, date, settings: S5 }));
    }
  }
  assert.equal(P.slotsForDay({ brandId: "zeecomedia", date: DATE, settings: S4 }).length, 4);
  assert.deepEqual(P.slotsForDay({ brandId: "zeecomedia", date: DATE, settings: S4 }).map((s) => s.window), ["morning", "midday", "afternoon", "evening"]);
  const a = P.slotsForDay({ brandId: "kleanledger", date: DATE, settings: S5 }).map((s) => s.localTime), b = P.slotsForDay({ brandId: "zeecomedia", date: DATE, settings: S5 }).map((s) => s.localTime);
  assert.notDeepEqual(a, b, "the two pages do not post at identical times");
  const times = new Set(Array.from({ length: 30 }, (_, d) => P.slotsForDay({ brandId: "kleanledger", date: P.addDays(DATE, d), settings: S5 })[0].localTime));
  assert.ok(times.size > 10, "times really vary day to day");
});

await ok("format mix: image / reel / carousel / image / image, reels per day 0-2", () => {
  const fm = (o) => P.slotsForDay({ brandId: "kleanledger", date: DATE, settings: brandSettings("kleanledger", o) }).map((s) => s.format);
  assert.deepEqual(fm({}), ["image", "reel", "carousel", "image", "image"]);
  assert.deepEqual(fm({ KL_REELS_PER_DAY: "0" }), ["image", "image", "carousel", "image", "image"]);
  assert.deepEqual(fm({ KL_REELS_PER_DAY: "2" }), ["image", "reel", "carousel", "reel", "image"]);
  assert.deepEqual(fm({ KL_POSTS_PER_DAY: "4" }), ["image", "reel", "carousel", "image"]);
});

await ok("catch-up: a day planned at 15:10 still gets all its posts, nothing lands in the past", () => {
  const now = Date.parse("2026-12-24T14:10:00Z"); // 15:10 Lagos
  const plan = P.planDay({ brand: "kleanledger", date: DATE, settings: S5, ideas: ideas("kleanledger"), nowMs: now });
  assert.equal(plan.drafts.length, 5);
  for (const d of plan.drafts) assert.ok(Date.parse(d.scheduledAt) >= now + 44 * 60000, d.scheduledAt);
  const ts = plan.drafts.map((d) => Date.parse(d.scheduledAt)).sort((a, b) => a - b);
  ts.slice(1).forEach((t, i) => assert.ok(t - ts[i] >= 29 * 60000, "posts are spaced at least 30 minutes apart"));
  assert.ok(plan.drafts.some((d) => d.caughtUp) && plan.drafts.some((d) => !d.caughtUp));
  const late = P.planDay({ brand: "kleanledger", date: DATE, settings: S5, ideas: ideas("kleanledger"), nowMs: Date.parse("2026-12-24T21:50:00Z") }); // 22:50 Lagos
  assert.ok(late.drafts.length < 5, "too late in the evening: extra posts are dropped, not scheduled after midnight");
  assert.equal(P.planDay({ brand: "kleanledger", date: "2026-12-23", settings: S5, ideas: ideas("kleanledger"), nowMs: now }).drafts.length, 0, "never plans the past");
  assert.equal(P.planDay({ brand: "kleanledger", date: "2026-12-25", settings: S5, ideas: ideas("kleanledger"), nowMs: now }).drafts.length, 5, "tomorrow keeps its natural times");
});

await ok("planning is idempotent and fills only missing windows; ideas are not reused", () => {
  const now = Date.parse("2026-12-24T05:00:00Z"), pool = ideas("zeecomedia");
  const plan = P.planDay({ brand: "zeecomedia", date: DATE, settings: S5, ideas: pool, nowMs: now });
  assert.equal(plan.drafts.length, 5); assert.deepEqual(plan.drafts.map((d) => d.id), ["morning", "midday", "afternoon", "evening", "night"].map((w) => `zeecomedia-${DATE}-${w}`));
  assert.equal(new Set(plan.usedIdeaIds).size, 5, "five different ideas");
  assert.deepEqual(plan.drafts.map((d) => d.format), ["image", "reel", "carousel", "image", "image"]);
  assert.equal(P.planDay({ brand: "zeecomedia", date: DATE, settings: S5, ideas: pool, nowMs: now, existing: plan.drafts }).drafts.length, 0);
  const partial = P.planDay({ brand: "zeecomedia", date: DATE, settings: S5, ideas: pool.filter((i) => !plan.usedIdeaIds.includes(i.id)), nowMs: now, existing: plan.drafts.slice(0, 3) });
  assert.deepEqual(partial.drafts.map((d) => d.window), ["evening", "night"]);
  assert.ok(plan.drafts.every((d) => d.status === "planned" && d.platforms.facebook.status === "pending" && d.platforms.instagram.status === "pending" && d.spec === null));
  const review = P.planDay({ brand: "zeecomedia", date: DATE, settings: brandSettings("zeecomedia", { ZC_REVIEW: "on", ZC_PLATFORMS: "instagram" }), ideas: pool, nowMs: now });
  assert.ok(review.drafts.every((d) => d.status === "draft" && d.platforms.facebook.status === "skipped"));
  const starved = P.planDay({ brand: "zeecomedia", date: DATE, settings: S5, ideas: pool.slice(0, 2), nowMs: now });
  assert.ok(starved.drafts.length <= 2 && starved.needIdeas);
  const other = P.planDay({ brand: "kleanledger", date: DATE, settings: S5, ideas: ideas("kleanledger"), nowMs: now, existing: plan.drafts });
  assert.equal(other.drafts.length, 5, "another brand's items never block this brand");
});

await ok("render selection: soonest first inside the horizon, reels first, capped by in-flight work", () => {
  const now = Date.parse("2026-12-24T05:00:00Z"), mk = (id, h, o = {}) => ({ id, status: "planned", format: "image", scheduledAt: new Date(now + h * 3600000).toISOString(), ...o });
  const items = [mk("late", 30), mk("a", 3), mk("b", 5, { format: "reel" }), mk("c", 1), mk("d", 9), mk("e", 11), mk("f", 12), mk("g", 13), mk("x", 2, { status: "rendering" })];
  const sel = P.selectForRender(items, now, { aheadHours: 20, batch: 6, inFlightMax: 8 });
  assert.ok(!sel.some((i) => i.id === "late"), "beyond the horizon");
  assert.equal(sel[0].id, "b", "reel first"); assert.equal(sel.length, 6);
  assert.deepEqual(P.selectForRender(items, now, { batch: 6, inFlightMax: 1 }), [], "no room while the renderer is busy");
  const stale = P.recoverStale([{ id: "r1", status: "rendering", attempts: 1, dispatchedAt: new Date(now - 3 * 3600000).toISOString() }, { id: "r2", status: "rendering", attempts: 3, dispatchedAt: new Date(now - 3 * 3600000).toISOString() }, { id: "r3", status: "rendering", attempts: 1, dispatchedAt: new Date(now - 10 * 60000).toISOString() }], now);
  assert.deepEqual(stale.map((s) => [s.id, s.patch.status]), [["r1", "planned"], ["r2", "failed"]]);
});

await ok("posting selection: due when time has come, skipped when hopelessly late", () => {
  const now = Date.parse("2026-12-24T12:00:00Z"), mk = (id, min, st = "ready") => ({ id, status: st, scheduledAt: new Date(now + min * 60000).toISOString() });
  const { due, missed } = P.dueForPosting([mk("past", -5), mk("future", 30), mk("old", -11 * 60), mk("render", -5, "rendering"), mk("posted", -5, "posted")], now);
  assert.deepEqual(due.map((i) => i.id), ["past"]); assert.deepEqual(missed.map((i) => i.id), ["old"]);
  assert.deepEqual(P.lateToRender([mk("w", -60, "planned"), mk("ok", 60, "planned"), mk("done", -60, "posted")], now).map((i) => i.id), ["w"]);
});

await ok("store: items round-trip, filter, and concurrent updates never lose a write", async () => {
  const st = createStore(memoryBlobs());
  const now = Date.parse("2026-12-24T05:00:00Z");
  const plan = P.planDay({ brand: "kleanledger", date: DATE, settings: S5, ideas: ideas("kleanledger"), nowMs: now });
  for (const d of plan.drafts) await st.putItem(d);
  assert.equal((await st.listItems({ brand: "kleanledger" })).length, 5); assert.equal((await st.listItems({ brand: "zeecomedia" })).length, 0);
  assert.equal((await st.listItems({ status: "planned" })).length, 5);
  const id = plan.drafts[0].id;
  await Promise.all([st.updateItem(id, () => ({ attempts: 1 })), st.updateItem(id, (c) => ({ notes: [...c.notes, "a"] })), st.updateItem(id, (c) => ({ error: "x" })), st.updateItem(id, (c) => ({ platforms: { ...c.platforms, facebook: { status: "posted" } } }))]);
  const it = await st.getItem(id);
  assert.equal(it.attempts, 1); assert.equal(it.error, "x"); assert.equal(it.platforms.facebook.status, "posted"); assert.deepEqual(it.notes, ["a"]);
  assert.equal(await st.updateItem("missing", () => ({})), null);
  const same = await st.updateItem(id, () => null); assert.equal(same.id, id);
  await st.putIdeas("kleanledger", { ideas: [1] }); assert.deepEqual((await st.getIdeas("kleanledger")).ideas, [1]);
  assert.deepEqual(await st.getBrandSettings("kleanledger"), {});
  await st.deleteItem(id); assert.equal(await st.getItem(id), null);
});

console.log(`\nplanner-test: ${n} passed`);
