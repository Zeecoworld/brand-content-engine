import { weightsFrom } from "./analytics.mjs";
// engine.mjs, orchestration: refresh ideas, plan days, dispatch renders,
// find due posts. Everything takes its collaborators as arguments
// (store, dispatch, now) so the whole flow runs in tests without network.
import { allBrands, brandById, brandSettings, TIMEZONE } from "./brands.mjs";
import { collectSignals, summariseInsights } from "./signals.mjs";
import { buildIdeas, mergeIdeas, offlineIdeas, recycleIdeas } from "./ideas.mjs";
import { planDay, localDate, addDays, selectForRender, recoverStale, dueForPosting } from "./planner.mjs";

/** Env settings overlaid with the owner's saved UI overrides (pause, 4 vs 5 posts, reels, platforms, review). */
export async function effectiveSettings(brand, store, env = process.env) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const base = brandSettings(b, env), o = (await store.getBrandSettings(b.id).catch(() => ({}))) || {};
  const out = { ...base };
  if (typeof o.auto === "boolean") out.auto = o.auto;
  if (typeof o.review === "boolean") out.review = o.review;
  if ([4, 5].includes(Number(o.postsPerDay))) out.postsPerDay = Number(o.postsPerDay);
  if ([0, 1, 2].includes(Number(o.reelsPerDay))) out.reelsPerDay = Number(o.reelsPerDay);
  if (Array.isArray(o.platforms)) { const p = o.platforms.filter((x) => x === "facebook" || x === "instagram"); if (p.length) out.platforms = p; }
  return out;
}

/** Ideas doc for a brand; created offline (instant, no network) the first time. */
export async function ensureIdeas(brandId, store, now = Date.now()) {
  let doc = await store.getIdeas(brandId);
  if (!doc || !Array.isArray(doc.ideas)) {
    doc = { brand: brandId, updatedAt: new Date(now).toISOString(), ideas: offlineIdeas(brandId, [], now), insights: summariseInsights(null), provider: "offline", error: "Not refreshed yet: showing evergreen ideas. Trends refresh runs every 3 hours, or press Refresh.", sources: [], firstRun: true };
    await store.putIdeas(brandId, doc);
  }
  return doc;
}

/** Collect Google Trends signals and rebuild the ideas for one brand. */
export async function refreshBrandIdeas(brandId, store, { now = Date.now(), collect = collectSignals, build = buildIdeas } = {}) {
  const prev = await ensureIdeas(brandId, store, now);
  const signals = await collect(brandId, { now });
  const taken = prev.ideas.map((i) => i.title);
  const { ideas: fresh, provider, error } = await build(brandId, signals, { existing: prev.ideas.map((i) => ({ title: i.title })), now });
  const doc = {
    brand: brandId, updatedAt: new Date(now).toISOString(), ideas: mergeIdeas(prev.ideas, fresh, now),
    insights: summariseInsights(signals), provider, error: error || (signals.anyLive ? null : "Google Trends could not be reached; ideas use the evergreen bank until it can."),
    sources: signals.sources, signalCount: signals.candidates.length, firstRun: false, takenCount: taken.length,
  };
  await store.putIdeas(brandId, doc);
  return doc;
}

/** Colours and font an item is rendered with; stored at dispatch so a later brand change can be detected. */
export const themeKey = (brand, env = process.env) => JSON.stringify(brandSettings(brand, env).theme);

/** Rendered media has its colours baked in: send unposted items with an outdated look back to the renderer. */
async function requeueOutdated(store, now, env) {
  const ids = [];
  for (const it of await store.listItems({ status: "ready" })) {
    const b = brandById(it.brand);
    // Items past their slot are left alone, so a redo never delays a post that is already due.
    if (!b || Date.parse(it.scheduledAt) <= now || it.themeKey === themeKey(b, env)) continue;
    let won = false;
    await store.updateItem(it.id, (c) => {
      if (c.status !== "ready") return null;
      won = true;
      return { status: "planned", spec: null, assets: null, captions: null, attempts: 0, error: null };
    });
    if (won) ids.push(it.id);
  }
  return ids;
}

const NEW_POOL_MIN = 8;
const isoNow = (now) => new Date(now).toISOString();

/**
 * One planning pass for every brand: top up today + tomorrow, recover stuck
 * renders, send due-soon items to the renderer. Safe to call every few minutes.
 */
export async function planAll({ store, dispatch, now = Date.now(), env = process.env, brands = allBrands() } = {}) {
  const summary = { created: [], dispatched: [], recovered: [], restyled: [], needIdeas: [], paused: [], errors: [] };
  const all = await store.listItems();

  for (const r of recoverStale(all, now)) { await store.updateItem(r.id, () => r.patch); summary.recovered.push(r.id); }

  summary.restyled = await requeueOutdated(store, now, env);

  for (const b of brands) {
    const settings = await effectiveSettings(b, store, env);
    if (!settings.auto) { summary.paused.push(b.id); continue; }
    const doc = await ensureIdeas(b.id, store, now);
    let ideas = doc.ideas, changed = false;
    const rec = recycleIdeas(ideas, now);
    if (rec.recycled) { ideas = rec.ideas; changed = true; }
    const topic = weightsFrom(await store.getMeta(`analytics/${b.id}`))?.pillars || {};
    const ranked = () => ideas.map((i) => (typeof i.score === "number" && topic[i.pillar] ? { ...i, score: i.score * (topic[i.pillar] / 2) } : i));
    const today = localDate(now, TIMEZONE);
    for (const date of [today, addDays(today, 1)]) {
      const existing = await store.listItems({ brand: b.id });
      const plan = planDay({ brand: b, date, settings, existing, ideas: ranked(), nowMs: now });
      for (const d of plan.drafts) {
        await store.putItem(d); summary.created.push(d.id);
        ideas = ideas.map((i) => (i.id === d.idea.id ? { ...i, status: "used", usedAt: isoNow(now), itemId: d.id } : i)); changed = true;
      }
      if (plan.needIdeas) summary.needIdeas.push(b.id);
    }
    if (changed) await store.putIdeas(b.id, { ...doc, ideas });
    if (ideas.filter((i) => i.status === "new").length < NEW_POOL_MIN && !summary.needIdeas.includes(b.id)) summary.needIdeas.push(b.id);
  }

  const fresh = await store.listItems({ status: ["planned", "rendering"] });
  const pick = selectForRender(fresh, now);
  if (pick.length) {
    try {
      await dispatch(pick);
      for (const it of pick) { await store.updateItem(it.id, (c) => ({ status: "rendering", attempts: (c.attempts || 0) + 1, dispatchedAt: isoNow(now), themeKey: themeKey(it.brand, env), error: null })); summary.dispatched.push(it.id); }
    } catch (e) { summary.errors.push(`dispatch: ${String(e.message).slice(0, 200)}`); }
  }
  return summary;
}

/** Claim items whose time has come (ready -> posting) so only one worker posts each. */
export async function claimDue({ store, now = Date.now() } = {}) {
  const ready = await store.listItems({ status: "ready" });
  const { due, missed } = dueForPosting(ready, now);
  const claimed = [];
  for (const it of due) {
    let won = false;
    await store.updateItem(it.id, (c) => { if (c.status !== "ready") return null; won = true; return { status: "posting", postingAt: isoNow(now) }; });
    if (won) claimed.push(it.id);
  }
  for (const it of missed) await store.updateItem(it.id, (c) => (c.status === "ready" ? { status: "skipped", error: "Missed its posting window by more than 10 hours, so it was not posted." } : null));
  return { claimed, missed: missed.map((m) => m.id) };
}

/** Items stuck in "posting" (function died) go back to ready after a while. */
export async function releaseStuckPosting({ store, now = Date.now(), minutes = 30 } = {}) {
  const stuck = (await store.listItems({ status: "posting" })).filter((i) => now - Date.parse(i.postingAt || i.updatedAt) > minutes * 60000);
  for (const i of stuck) await store.updateItem(i.id, () => ({ status: "ready", error: "Posting did not finish; it will be retried." }));
  return stuck.map((i) => i.id);
}

/** Items older than `days` that are finished (posted/skipped/failed) are deleted to keep storage small. */
export async function pruneOld({ store, now = Date.now(), days = 21 } = {}) {
  const old = (await store.listItems({ status: ["posted", "skipped", "failed"] })).filter((i) => now - Date.parse(i.scheduledAt) > days * 864e5);
  for (const i of old) await store.deleteItem(i.id);
  return old.length;
}

/**
 * Posted items keep their media on Cloudinary for a few days (a retry or a
 * look at the preview may need it), then it is deleted so the free quota
 * never fills up. The item record stays for the history view.
 */
export async function cleanupAssets({ store, now = Date.now(), destroy, days = 3 } = {}) {
  let n = 0;
  for (const it of await store.listItems({ status: "posted" })) {
    if (it.assetsDeleted || !it.assets || now - Date.parse(it.postedAt || it.scheduledAt) < days * 864e5) continue;
    try {
      for (const img of it.assets.images || []) if (img.publicId) await destroy(img.publicId, "image");
      if (it.assets.video?.publicId) await destroy(it.assets.video.publicId, "video");
      if (it.assets.cover?.publicId) await destroy(it.assets.cover.publicId, "image");
      await store.updateItem(it.id, () => ({ assetsDeleted: true })); n++;
    } catch { /* leave it; the next pass retries */ }
  }
  return n;
}
