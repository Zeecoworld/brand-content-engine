import { stores } from "../lib/store.mjs";
import { refreshBrandIdeas } from "../lib/engine.mjs";
import { BRAND_IDS } from "../lib/brands.mjs";
import { workerOk } from "../lib/auth.mjs";

// Background (15 min): Google Trends signals -> ideas, per brand. Started by
// the 10-minute tick (when ideas are >3 h old) or by the Refresh button.
export default async (req) => {
  if (!workerOk(req)) return;
  const body = await req.json().catch(() => ({}));
  const brands = (Array.isArray(body.brands) && body.brands.length ? body.brands : BRAND_IDS).filter((b) => BRAND_IDS.includes(b));
  const store = stores();
  for (const b of brands) {
    try { const d = await refreshBrandIdeas(b, store); console.log(`[refresh] ${b}: ${d.ideas.length} ideas via ${d.provider}${d.error ? ` (${d.error})` : ""}`); }
    catch (e) { console.error(`[refresh] ${b} failed:`, e?.stack || e); }
  }
};
