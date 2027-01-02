import { stores } from "../lib/store.mjs";
import { workerOk } from "../lib/auth.mjs";
import { BRAND_IDS } from "../lib/brands.mjs";
import { collect } from "../lib/analytics.mjs";

export default async (req) => {
  if (!workerOk(req)) return;
  for (const brand of BRAND_IDS) {
    const r = await collect({ store: stores(), brand }).catch((e) => ({ rows: [], errors: [e.message] }));
    console.log(`[analytics] ${brand}: ${r.rows.length} posts ${r.errors.join("; ")}`);
  }
};
