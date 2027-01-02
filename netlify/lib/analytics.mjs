// Collects post numbers from Meta, ranks styles and topics, and turns that into weights.
import { brandById, brandEnv } from "./brands.mjs";
import { graphBase } from "./instagram.mjs";

export const MIN_POSTS = 30; // below this the numbers are too noisy to act on
const DAY = 864e5;

async function get(env, token, path, fetchImpl) {
  const r = await fetchImpl(`${graphBase(env)}/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  const j = await r.json();
  if (j.error) throw new Error(`GET ${path.split("?")[0]}: ${j.error.message}`);
  return j;
}

async function metrics(item, env, fetchImpl, errors, skipped) {
  const n = { views: 0, likes: 0, comments: 0, saves: 0, shares: 0 };
  let got = false;
  // A post Meta cannot find (deleted, or hidden from this token) is listed by name instead of shown as a raw error.
  const tryGet = async (fn, platform) => {
    try { await fn(); got = true; } catch (e) {
      if (/does not exist|Unsupported get request/i.test(e.message)) skipped.add(`${item.spec?.title || item.idea?.title || item.id} (${platform}${/\/insights:/.test(e.message) ? " insights" : ""})`);
      else errors.add(e.message.slice(0, 160));
    }
  };
  const ig = item.platforms?.instagram, fb = item.platforms?.facebook;
  if (ig?.status === "posted" && ig.id) {
    const token = env.IG_ACCESS_TOKEN || env.FB_PAGE_ACCESS_TOKEN;
    await tryGet(async () => { const m = await get(env, token, `${ig.id}?fields=like_count,comments_count`, fetchImpl); n.likes += m.like_count || 0; n.comments += m.comments_count || 0; }, "Instagram");
    await tryGet(async () => {
      const m = await get(env, token, `${ig.id}/insights?metric=views,saved,shares`, fetchImpl);
      for (const d of m.data || []) n[d.name === "saved" ? "saves" : d.name] += d.values?.[0]?.value || 0;
    }, "Instagram");
  }
  if (fb?.status === "posted" && fb.id) {
    const video = item.format === "reel" || !!item.assets?.video;
    await tryGet(async () => {
      const m = await get(env, env.FB_PAGE_ACCESS_TOKEN, `${fb.id}?fields=${video ? "views," : "shares,"}likes.summary(true),comments.summary(true)`, fetchImpl);
      n.views += m.views || 0; n.shares += m.shares?.count || 0;
      n.likes += m.likes?.summary?.total_count || 0; n.comments += m.comments?.summary?.total_count || 0;
    }, "Facebook");
  }
  return got ? n : null;
}

const scoreOf = (n) => n.views + 10 * n.likes + 20 * n.comments + 30 * (n.saves + n.shares);

/** Average of each style/topic relative to the average of its own format (1 = typical). */
export function rank(rows, key) {
  const mean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  const byFormat = {}, groups = {};
  for (const r of rows) (byFormat[r.format] ||= []).push(r.score);
  for (const r of rows) if (r[key]) (groups[r[key]] ||= []).push(r.score / (mean(byFormat[r.format]) || 1));
  return Object.entries(groups).map(([name, a]) => ({ name, posts: a.length, index: Math.round(mean(a) * 100) / 100 })).sort((a, b) => b.index - a.index);
}

/** 3 = favour, 2 = normal, 1 = still tested now and then. */
export function weightsFrom(report) {
  if (!report || report.rows.length < MIN_POSTS) return null;
  const of = (list) => Object.fromEntries(list.filter((x) => x.posts >= 3).map((x) => [x.name, x.index > 1.25 ? 3 : x.index < 0.75 ? 1 : 2]));
  return { styles: of(report.styles), pillars: of(report.pillars) };
}

export async function collect({ store, brand, env = process.env, fetchImpl = fetch, now = Date.now() }) {
  const benv = brandEnv(brandById(brand), env), errors = new Set(), skipped = new Set(), rows = [];
  const items = (await store.listItems({ brand, status: ["posted", "partial"], fromIso: new Date(now - 30 * DAY).toISOString() }))
    .filter((i) => now - Date.parse(i.scheduledAt) > 2 * DAY);
  for (const it of items) {
    const n = await metrics(it, benv, fetchImpl, errors, skipped);
    if (n) rows.push({ id: it.id, title: it.spec?.title || it.idea?.title || "", format: it.format, style: it.spec?.style || "classic", pillar: it.idea?.pillar || null, window: it.window, ...n, score: scoreOf(n) });
  }
  rows.sort((a, b) => b.score - a.score);
  const report = { updatedAt: new Date(now).toISOString(), rows, styles: rank(rows, "style"), pillars: rank(rows, "pillar"), windows: rank(rows, "window"), errors: [...errors].slice(0, 5), skipped: [...skipped].slice(0, 5) };
  await store.putMeta(`analytics/${brand}`, report);
  return report;
}
