import { safe } from "../lib/safe.mjs";
import { stores } from "../lib/store.mjs";
import { adminOk, forbidden, json } from "../lib/auth.mjs";
import { BRAND_IDS, TIMEZONE } from "../lib/brands.mjs";
import { effectiveSettings, planAll, ensureIdeas } from "../lib/engine.mjs";
import { dispatchRender } from "../lib/dispatch.mjs";
import { callBackground } from "../lib/bg.mjs";
import { localDate, addDays, localToUtcMs } from "../lib/planner.mjs";
import { ideaSuits } from "../lib/ideas.mjs";

const compact = (i) => ({
  id: i.id, brand: i.brand, format: i.format, status: i.status, window: i.window, scheduledAt: i.scheduledAt, caughtUp: !!i.caughtUp, attempts: i.attempts || 0,
  error: i.error || null, stage: i.stage || null, detail: i.detail || null,
  idea: i.idea ? { id: i.idea.id, title: i.idea.title, pillar: i.idea.pillar, spark: i.idea.spark, source: i.idea.source, why: i.idea.insight?.why || null, signal: i.idea.insight?.signal || null, query: i.idea.insight?.query || null } : null,
  title: i.spec?.title || i.idea?.title || "", captions: i.captions || null, assets: i.assets || null, platforms: i.platforms || {}, slides: i.spec?.slides?.length || i.spec?.scenes?.length || 0,
  postedAt: i.postedAt || null,
});

// UI API for the Queue/calendar page.
// GET  /api/queue?brand=&days=3   items from yesterday to +days, plus brand settings
// POST {action: approve|retry|post-now|skip|delete|reschedule|regenerate|swap-idea|add-idea|settings|plan-now, ...}
export default safe(async (req) => {
  if (!adminOk(req)) return forbidden();
  const store = stores(), now = Date.now();
  if (req.method === "GET") {
    const u = new URL(req.url), brand = u.searchParams.get("brand"), days = Math.min(14, Math.max(1, Number(u.searchParams.get("days")) || 3));
    const today = localDate(now), fromIso = new Date(localToUtcMs(addDays(today, -1), "00:00")).toISOString(), toIso = new Date(localToUtcMs(addDays(today, days), "23:59")).toISOString();
    const items = (await store.listItems({ brand: BRAND_IDS.includes(brand) ? brand : undefined, fromIso, toIso })).map(compact);
    const settings = {};
    for (const id of BRAND_IDS) settings[id] = await effectiveSettings(id, store);
    const count = (s) => items.filter((i) => i.status === s).length;
    const analytics = {};
    for (const id of BRAND_IDS) analytics[id] = await store.getMeta(`analytics/${id}`);
    return json({ analytics, now: new Date(now).toISOString(), timezone: TIMEZONE, today, items, settings, stats: { planned: count("planned"), rendering: count("rendering"), ready: count("ready"), posted: count("posted"), failed: count("failed"), partial: count("partial"), draft: count("draft") } });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  const item = b.id ? await store.getItem(b.id) : null;
  const need = () => { if (!item) throw Object.assign(new Error("Item not found"), { status: 404 }); return item; };
  try {
    switch (b.action) {
      case "approve": need(); await store.updateItem(b.id, (c) => (c.status === "draft" ? { status: "planned" } : null)); return json({ ok: true });
      case "post-now": {
        need();
        if (!item.assets || !["ready", "failed", "partial"].includes(item.status)) return json({ error: "Only rendered items can be posted." }, 400);
        await store.updateItem(b.id, () => ({ status: "posting", postingAt: new Date().toISOString(), error: null }));
        await callBackground("post-item-background", { id: b.id, only: ["facebook", "instagram"].includes(b.platform) ? b.platform : null });
        return json({ ok: true });
      }
      case "retry": {
        need();
        if (item.assets) { await store.updateItem(b.id, () => ({ status: "posting", postingAt: new Date().toISOString(), error: null })); await callBackground("post-item-background", { id: b.id, only: ["facebook", "instagram"].includes(b.platform) ? b.platform : null }); }
        else await store.updateItem(b.id, () => ({ status: "planned", attempts: 0, error: null }));
        return json({ ok: true });
      }
      case "regenerate": need(); if (["posting", "posted"].includes(item.status)) return json({ error: "Already posted or posting." }, 400);
        await store.updateItem(b.id, () => ({ status: "planned", spec: null, assets: null, captions: null, attempts: 0, error: null, stage: null })); return json({ ok: true });
      case "skip": need(); await store.updateItem(b.id, () => ({ status: "skipped", error: "Skipped by you." })); return json({ ok: true });
      case "delete": need(); if (item.status === "posting") return json({ error: "It is posting right now." }, 400); await store.deleteItem(b.id); return json({ ok: true });
      case "reschedule": {
        need(); const t = Date.parse(b.scheduledAt);
        if (!Number.isFinite(t) || t < now - 6e4 || t > now + 14 * 864e5) return json({ error: "Pick a time between now and two weeks ahead." }, 400);
        await store.updateItem(b.id, () => ({ scheduledAt: new Date(t).toISOString(), caughtUp: false })); return json({ ok: true });
      }
      case "swap-idea": {
        need(); if (["posting", "posted", "rendering"].includes(item.status)) return json({ error: "Wait until it finishes rendering." }, 400);
        const doc = await ensureIdeas(item.brand, store), idea = doc.ideas.find((i) => i.id === b.ideaId && i.status === "new");
        if (!idea) return json({ error: "That idea is not available." }, 400);
        if (!ideaSuits(idea, item.format)) return json({ error: `That idea needs 3+ tips to be a ${item.format}.` }, 400);
        const ideas = doc.ideas.map((i) => (i.id === idea.id ? { ...i, status: "used", usedAt: new Date().toISOString(), itemId: item.id } : i.id === item.idea?.id ? { ...i, status: "new", usedAt: null, itemId: null } : i));
        await store.putIdeas(item.brand, { ...doc, ideas });
        await store.updateItem(b.id, () => ({ idea: { id: idea.id, title: idea.title, hook: idea.hook, pillar: idea.pillar, format: idea.format, points: idea.points, takeaway: idea.takeaway, insight: idea.insight, source: idea.source, spark: idea.spark }, status: "planned", spec: null, assets: null, captions: null, attempts: 0, error: null }));
        return json({ ok: true });
      }
      case "add-idea": {
        if (!BRAND_IDS.includes(b.brand)) return json({ error: "Unknown brand" }, 400);
        const doc = await ensureIdeas(b.brand, store), idea = doc.ideas.find((i) => i.id === b.ideaId);
        if (!idea) return json({ error: "Idea not found" }, 404);
        const format = ["image", "carousel", "reel"].includes(b.format) && ideaSuits(idea, b.format) ? b.format : idea.format;
        const when = Math.max(now + 20 * 60000, Date.parse(b.scheduledAt) || 0), s = await effectiveSettings(b.brand, store);
        const id = `${b.brand}-manual-${now.toString(36)}`;
        await store.putItem({ id, brand: b.brand, format, window: "manual", slotDate: localDate(when), scheduledAt: new Date(when).toISOString(), status: "planned", idea: { id: idea.id, title: idea.title, hook: idea.hook, pillar: idea.pillar, format, points: idea.points || [], takeaway: idea.takeaway || "", insight: idea.insight, source: idea.source, spark: idea.spark }, spec: null, assets: null, captions: null,
          platforms: { facebook: { status: s.platforms.includes("facebook") ? "pending" : "skipped" }, instagram: { status: s.platforms.includes("instagram") ? "pending" : "skipped" } }, attempts: 0, error: null, notes: ["Added by you from the Ideas tab"], createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() });
        await store.putIdeas(b.brand, { ...doc, ideas: doc.ideas.map((i) => (i.id === idea.id ? { ...i, status: "used", usedAt: new Date(now).toISOString(), itemId: id } : i)) });
        return json({ ok: true, id });
      }
      case "settings": {
        if (!BRAND_IDS.includes(b.brand)) return json({ error: "Unknown brand" }, 400);
        const cur = await store.getBrandSettings(b.brand), next = { ...cur };
        if (typeof b.auto === "boolean") next.auto = b.auto;
        if (typeof b.review === "boolean") next.review = b.review;
        if ([4, 5].includes(Number(b.postsPerDay))) next.postsPerDay = Number(b.postsPerDay);
        if ([0, 1, 2].includes(Number(b.reelsPerDay))) next.reelsPerDay = Number(b.reelsPerDay);
        if (Array.isArray(b.platforms)) { const p = b.platforms.filter((x) => x === "facebook" || x === "instagram"); if (p.length) next.platforms = p; }
        await store.putBrandSettings(b.brand, next); return json({ ok: true, settings: await effectiveSettings(b.brand, store) });
      }
      case "plan-now": { const s = await planAll({ store, dispatch: (items) => dispatchRender(items), now }); return json({ ok: true, ...s }); }
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) { return json({ error: String(e.message).slice(0, 300) }, e.status || 500); }
});
export const config = { path: "/api/queue" };
