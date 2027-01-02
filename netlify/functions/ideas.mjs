import { safe } from "../lib/safe.mjs";
import { stores } from "../lib/store.mjs";
import { ensureIdeas } from "../lib/engine.mjs";
import { BRAND_IDS, brandById } from "../lib/brands.mjs";
import { adminOk, forbidden, json } from "../lib/auth.mjs";
import { callBackground } from "../lib/bg.mjs";

// GET  /api/ideas?brand=kleanledger   ideas + Google Trends insights for a brand
// POST {action: refresh|dismiss|restore, brand, id}
export default safe(async (req) => {
  if (!adminOk(req)) return forbidden();
  const store = stores();
  if (req.method === "GET") {
    const brand = new URL(req.url).searchParams.get("brand");
    if (!BRAND_IDS.includes(brand)) return json({ error: "Unknown brand" }, 400);
    const doc = await ensureIdeas(brand, store);
    return json({ brand, name: brandById(brand).name, ...doc, counts: { new: doc.ideas.filter((i) => i.status === "new").length, used: doc.ideas.filter((i) => i.status === "used").length, dismissed: doc.ideas.filter((i) => i.status === "dismissed").length } });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  if (!BRAND_IDS.includes(b.brand)) return json({ error: "Unknown brand" }, 400);
  if (b.action === "refresh") { await callBackground("refresh-background", { brands: [b.brand] }); return json({ ok: true, message: "Refreshing from Google Trends. Reload in about a minute." }); }
  if (b.action === "dismiss" || b.action === "restore") {
    const doc = await ensureIdeas(b.brand, store);
    const ideas = doc.ideas.map((i) => (i.id === b.id ? { ...i, status: b.action === "dismiss" ? "dismissed" : "new", usedAt: b.action === "dismiss" ? new Date().toISOString() : null } : i));
    await store.putIdeas(b.brand, { ...doc, ideas });
    return json({ ok: true });
  }
  return json({ error: "Unknown action" }, 400);
});
export const config = { path: "/api/ideas" };
