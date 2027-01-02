import { safe } from "../lib/safe.mjs";
import { stores } from "../lib/store.mjs";
import { planAll, claimDue, releaseStuckPosting, pruneOld, cleanupAssets } from "../lib/engine.mjs";
import { destroyAsset } from "../lib/cloud.mjs";
import { dispatchRender } from "../lib/dispatch.mjs";
import { BRAND_IDS } from "../lib/brands.mjs";
import { callBackground } from "../lib/bg.mjs";

// Scheduled every 10 minutes (Netlify scheduled functions have a 30 s limit,
// so this only decides and fans out; the slow work runs in *-background
// functions):
//   1. free stuck "posting" items, 2. plan today+tomorrow for both brands and
//   send due-soon items to the renderer, 3. start posting items whose time
//   has come, 4. refresh ideas when they are older than 3 hours, 5. prune.
export default safe(async () => {
  const store = stores(), now = Date.now(), out = { at: new Date(now).toISOString() };
  out.released = await releaseStuckPosting({ store, now });
  out.plan = await planAll({ store, dispatch: (items) => dispatchRender(items), now });
  const due = await claimDue({ store, now });
  out.posting = due.claimed; out.missed = due.missed;
  for (const id of due.claimed) await callBackground("post-item-background", { id }).catch((e) => (out.plan.errors.push(`post ${id}: ${e.message}`)));
  const stale = [];
  for (const b of BRAND_IDS) {
    const doc = await store.getIdeas(b);
    if (!doc || doc.firstRun || now - Date.parse(doc.updatedAt || 0) > 3 * 3600000 || out.plan.needIdeas.includes(b)) stale.push(b);
  }
  const lastRefresh = (await store.getMeta("refresh-requested")) || 0;
  if (stale.length && now - lastRefresh > 20 * 60000) {
    await store.putMeta("refresh-requested", now);
    await callBackground("refresh-background", { brands: stale }).catch((e) => out.plan.errors.push(`refresh: ${e.message}`));
    out.refresh = stale;
  }
  if (now - ((await store.getMeta("analytics-at")) || 0) > 24 * 3600000) {
    await store.putMeta("analytics-at", now);
    await callBackground("analytics-background", {}).catch((e) => out.plan.errors.push(`analytics: ${e.message}`));
  }
  if (new Date(now).getUTCMinutes() < 10) {
    if (process.env.CLOUDINARY_API_SECRET) out.assetsDeleted = await cleanupAssets({ store, now, destroy: (id, kind) => destroyAsset(id, kind) }).catch(() => 0);
    if (new Date(now).getUTCHours() === 2) out.pruned = await pruneOld({ store, now });
  }
  console.log("[tick]", JSON.stringify({ created: out.plan.created.length, dispatched: out.plan.dispatched.length, restyled: out.plan.restyled.length, posting: out.posting.length, refresh: out.refresh, errors: out.plan.errors }));
  return Response.json(out);
});
export const config = { schedule: "*/10 * * * *" };
