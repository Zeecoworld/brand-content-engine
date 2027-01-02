import { safe } from "../lib/safe.mjs";
import { stores } from "../lib/store.mjs";
import { workerOk, forbidden, json } from "../lib/auth.mjs";
import { brandById } from "../lib/brands.mjs";
import { clip } from "../lib/spec.mjs";

// The render worker reports progress and results here (x-worker-secret).
// On "ready" the spec, captions and Cloudinary assets are stored on the item.
export default safe(async (req) => {
  if (req.method !== "POST" || !workerOk(req)) return forbidden();
  const b = await req.json().catch(() => ({}));
  const store = stores();
  const cur = b.id && (await store.getItem(b.id));
  if (!cur || !["rendering", "ready", "failed"].includes(b.status)) return json({ error: "Bad request" }, 400);
  const now = new Date().toISOString(), patch = { status: b.status };
  if (b.status === "rendering") { patch.stage = clip(b.stage, 24); patch.detail = clip(b.detail, 100); }
  if (b.status === "failed") Object.assign(patch, { error: clip(b.error || "Unknown render error", 300), failedAt: now, stage: null });
  if (b.status === "ready") {
    if (!brandById(cur.brand)) return json({ error: "Unknown brand" }, 400);
    const imgs = Array.isArray(b.assets?.images) ? b.assets.images.slice(0, 10).map((i) => ({ url: clip(i.url, 500), publicId: clip(i.publicId, 200), w: i.w || null, h: i.h || null })).filter((i) => /^https:\/\//.test(i.url)) : [];
    const video = b.assets?.video?.url && /^https:\/\//.test(b.assets.video.url) ? { url: clip(b.assets.video.url, 500), publicId: clip(b.assets.video.publicId, 200), durationSec: Number(b.assets.video.durationSec) || null } : null;
    if (cur.format === "reel" ? !video : !imgs.length) return json({ error: "Ready report has no assets" }, 400);
    Object.assign(patch, {
      readyAt: now, error: null, stage: null, detail: null, spec: b.spec || null, captions: { facebook: clip(b.captions?.facebook, 4000), instagram: clip(b.captions?.instagram, 2200) },
      assets: { images: imgs, video, cover: b.assets?.cover?.url && /^https:\/\//.test(b.assets.cover.url) ? { url: clip(b.assets.cover.url, 500), publicId: clip(b.assets.cover.publicId, 200) } : null },
      aiProvider: clip(b.aiProvider, 60), photoCredits: Array.isArray(b.photoCredits) ? b.photoCredits.slice(0, 12).map((x) => clip(x, 120)) : [],
    });
  }
  await store.updateItem(b.id, () => patch);
  return json({ ok: true });
});
export const config = { path: "/api/queue-status" };
