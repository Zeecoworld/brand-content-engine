// GET /api/meta-check          tests each brand's Page and Instagram ids with its own token.
// GET /api/meta-check?id=123   also says which brand's token can see that object. Tokens are never returned.
import { safe } from "../lib/safe.mjs";
import { adminOk, forbidden, json } from "../lib/auth.mjs";
import { BRAND_IDS, brandById, brandEnv } from "../lib/brands.mjs";
import { graphBase } from "../lib/instagram.mjs";

export default safe(async (req) => {
  if (!adminOk(req)) return forbidden();
  const id = (new URL(req.url).searchParams.get("id") || "").replace(/\D/g, "");
  const out = {};
  for (const b of BRAND_IDS) {
    const env = brandEnv(brandById(b));
    const get = async (objectId, fields, token) => {
      if (!objectId || !token) return "not configured";
      const r = await fetch(`${graphBase(env)}/${encodeURIComponent(objectId)}?fields=${fields}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => ({}));
      return j.error ? `ERROR ${j.error.code}: ${j.error.message}` : j;
    };
    out[b] = {
      facebookPage: await get(env.FB_PAGE_ID, "name", env.FB_PAGE_ACCESS_TOKEN),
      linkedInstagram: await get(env.FB_PAGE_ID, "instagram_business_account", env.FB_PAGE_ACCESS_TOKEN),
      instagramIdInSettings: env.IG_USER_ID || "missing",
      instagramAccount: await get(env.IG_USER_ID, "username", env.IG_ACCESS_TOKEN),
      ...(id ? { object: await get(id, "id", env.IG_ACCESS_TOKEN) } : {}),
    };
  }
  return json(out);
});
export const config = { path: "/api/meta-check" };
