// GET  /api/distribute   what was published, the last test draft and last error
// POST /api/distribute   {"dry": true} writes a test draft; {"dry": false} publishes one now
import { safe } from "../lib/safe.mjs";
import { stores } from "../lib/store.mjs";
import { adminOk, forbidden, json } from "../lib/auth.mjs";
import { callBackground } from "../lib/bg.mjs";

export default safe(async (req) => {
  if (!adminOk(req)) return forbidden();
  const store = stores();
  if (req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    await callBackground("distribute-background", { dry: b.dry !== false });
    return json({ started: true, dry: b.dry !== false });
  }
  return json({ log: (await store.getMeta("distribution"))?.log || [], preview: await store.getMeta("distribution-preview"), lastError: await store.getMeta("distribution-error") });
});
export const config = { path: "/api/distribute" };
