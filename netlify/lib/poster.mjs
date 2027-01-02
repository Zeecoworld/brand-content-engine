// poster.mjs, publish ONE content item to its brand's Facebook Page and
// Instagram account. Routing by format:
//   image / carousel -> meta.mjs (photo post / multi-photo post; IG image / carousel)
//   reel             -> facebook.mjs + instagram.mjs (Reels upload flows)
// A failure on one platform never blocks the other, and only platforms that
// are not yet "posted" are attempted, so a retry never double-posts.
import { brandById, brandEnv, brandSettings } from "./brands.mjs";
import { postPhotosToFacebook, postImageToInstagram, postCarouselToInstagram } from "./meta.mjs";
import { postToFacebook } from "./facebook.mjs";
import { postToInstagram } from "./instagram.mjs";

const msg = (e) => String(e?.message || e).slice(0, 400);
const isFinal = (s) => s === "posted";

/** Overall item status from its platform statuses. */
export function summarisePlatforms(platforms) {
  const entries = Object.values(platforms || {}).filter((p) => p && p.status !== "skipped");
  if (!entries.length) return { status: "failed", error: "No platform selected for this item." };
  const posted = entries.filter((p) => p.status === "posted").length;
  const failed = entries.filter((p) => p.status === "failed");
  const waiting = entries.filter((p) => ["processing", "pending", "posting"].includes(p.status));
  const unconfigured = entries.filter((p) => p.status === "not_configured");
  if (posted === entries.length) return { status: "posted", error: null };
  if (posted > 0 && !failed.length && !waiting.length) return { status: "posted", error: unconfigured.length ? `${unconfigured.length} platform(s) not configured` : null };
  if (posted > 0) return { status: "partial", error: failed[0]?.error || waiting[0]?.note || null };
  if (waiting.length && !failed.length) return { status: "ready", error: waiting[0]?.note || "Waiting on Instagram to finish processing" };
  return { status: "failed", error: failed[0]?.error || unconfigured[0]?.note || "Posting failed" };
}

/**
 * Post an item. `deps.download(url)` fetches the MP4 bytes (Facebook Reels
 * binary upload); `deps.fetchImpl` is injectable for tests.
 * Returns { platforms, status, error }, the caller persists it.
 */
export async function postItem(item, { env = process.env, deps = {}, only = null } = {}) {
  const brand = brandById(item.brand);
  if (!brand) throw new Error(`Unknown brand "${item.brand}"`);
  const benv = brandEnv(brand, env), settings = brandSettings(brand, env);
  const platforms = { ...(item.platforms || {}) };
  const sel = (p) => platforms[p] && platforms[p].status !== "skipped" && (!only || only === p);
  const cap = item.captions || {}, assets = item.assets || {};
  const images = (assets.images || []).map((i) => i.url), alts = (item.spec?.slides || []).map((s) => [s.headline, s.body].filter(Boolean).join(". "));
  const fetchImpl = deps.fetchImpl;
  const common = fetchImpl ? { fetchImpl } : {};

  async function run(p, fn) {
    if (!sel(p) || isFinal(platforms[p].status)) return;
    platforms[p] = { ...platforms[p], status: "posting" };
    try {
      const r = await fn();
      platforms[p] = { status: r.status, id: r.id || r.mediaId || null, url: r.url || null, note: r.note || null, containerId: r.containerId || null, postedAt: r.status === "posted" ? new Date().toISOString() : null, error: null };
    } catch (e) {
      platforms[p] = { status: "failed", error: msg(e), failedAt: new Date().toISOString(), attempts: (platforms[p].attempts || 0) + 1 };
    }
  }

  const isVideo = item.format === "reel" || !!assets.video?.url; // animated posts go out as Reels
  const needsImages = !isVideo;
  if (needsImages && !images.length) {
    for (const p of ["facebook", "instagram"]) if (sel(p) && !isFinal(platforms[p].status)) platforms[p] = { status: "failed", error: "No rendered images on this item." };
  } else if (isVideo && !assets.video?.url) {
    for (const p of ["facebook", "instagram"]) if (sel(p) && !isFinal(platforms[p].status)) platforms[p] = { status: "failed", error: "No rendered video on this item." };
  } else {
    await run("facebook", async () => {
      if (isVideo) {
        const wantsBytes = String(benv.FB_UPLOAD_SOURCE || "binary").toLowerCase() !== "url";
        const buffer = wantsBytes ? await (deps.download || defaultDownload)(assets.video.url) : null;
        return postToFacebook({ title: item.spec?.title, caption: cap.facebook, hashtags: [], videoUrl: assets.video.url, buffer, durationSec: assets.video.durationSec || null, env: benv, ...common });
      }
      return postPhotosToFacebook({ imageUrls: images, caption: cap.facebook, altTexts: alts, env: benv, ...common });
    });
    await run("instagram", async () => {
      if (isVideo) return postToInstagram({ title: item.spec?.title, caption: cap.instagram, hashtags: [], videoUrl: assets.video.url, coverUrl: assets.cover?.url || null, durationSec: assets.video.durationSec || null, env: benv, ...common });
      if (item.format === "carousel") return postCarouselToInstagram({ imageUrls: images, caption: cap.instagram, altTexts: alts, env: benv, ...common });
      return postImageToInstagram({ imageUrl: images[0], caption: cap.instagram, altText: alts[0], env: benv, ...common });
    });
  }
  const sum = summarisePlatforms(platforms);
  return { platforms, ...sum, settingsUsed: { platforms: settings.platforms } };
}

async function defaultDownload(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not download the rendered video (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}
