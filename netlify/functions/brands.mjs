import { safe } from "../lib/safe.mjs";
import { adminOk, forbidden, json } from "../lib/auth.mjs";
import { allBrands, brandStatus, TIMEZONE, WINDOWS } from "../lib/brands.mjs";
import { stores } from "../lib/store.mjs";
import { effectiveSettings } from "../lib/engine.mjs";

// Connection + settings status for both brands (never includes tokens).
export default safe(async (req) => {
  if (!adminOk(req)) return forbidden();
  const store = stores();
  const brands = [];
  for (const b of allBrands()) brands.push({ ...brandStatus(b), settings: await effectiveSettings(b, store) });
  return json({ timezone: TIMEZONE, windows: WINDOWS, brands, secured: !!process.env.ADMIN_PASSWORD, gemini: !!process.env.GEMINI_API_KEY, stock: !!(process.env.PEXELS_API_KEY || process.env.PIXABAY_API_KEY) });
});
export const config = { path: "/api/brands" };
