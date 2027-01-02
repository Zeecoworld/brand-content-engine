// meta.mjs, Facebook Page and Instagram posting for IMAGES and CAROUSELS
// (videos reuse facebook.mjs / instagram.mjs, which already handle Reels).
// All calls take the brand's env (brands.mjs brandEnv) so each Page uses its
// own tokens. Meta fetches the images itself, so every URL must be public
// HTTPS: the worker uploads renders to Cloudinary first. Instagram accepts
// JPEG only for images, which is why the worker renders JPEGs.
//
// Facebook   single photo: POST /{page}/photos {url, caption, published}
//            multi photo:  upload each unpublished (temporary) then POST
//                          /{page}/feed {message, attached_media[]}
// Instagram  image:    POST /{ig}/media {image_url, caption} -> media_publish
//            carousel: child containers (is_carousel_item) -> CAROUSEL
//                      container {children} -> media_publish
import { xfetch } from "./llm.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = (env, which) => `https://graph.facebook.com/${String(which === "ig" ? env.IG_GRAPH_VERSION : env.FB_GRAPH_VERSION || "v27.0").match(/^v\d+\.\d+$/)?.[0] || "v27.0"}`;
const https = (u) => typeof u === "string" && /^https:\/\//i.test(u);
export const MAX_CAROUSEL = 10;

export class MetaError extends Error {
  constructor(message, { status, code, subcode, transient } = {}) { super(message); this.status = status; this.code = code; this.subcode = subcode; this.transient = !!transient; }
}
/** Turn Graph error codes into something an owner can act on. */
export function explainMetaError(code, message) {
  if (code === 190) return `${message}, the access token expired or was revoked; generate a new long-lived Page token.`;
  if (code === 10 || code === 200 || code === 283) return `${message}, the token is missing a permission (pages_manage_posts / instagram_content_publish) or the app role.`;
  if (code === 368 || code === 1390008) return `${message}, Facebook temporarily blocked posting (spam filter); retry later and slow the schedule.`;
  if (code === 100 && /does not exist|Unsupported (get|post) request/i.test(message)) return `${message} Check that the ID is the right kind for this brand (the Instagram professional account id, not a post or container id) and that the token belongs to the Page linked to it. Open /api/meta-check to test.`;
  return message;
}

async function graph(env, which, path, { method = "POST", body = null, query = null, label, fetchImpl = xfetch, retries = 2, timeout = 60000 } = {}) {
  const token = which === "ig" ? env.IG_ACCESS_TOKEN : env.FB_PAGE_ACCESS_TOKEN;
  const url = base(env, which) + path + (query ? `?${new URLSearchParams(query)}` : "");
  let last;
  for (let a = 0; a <= retries; a++) {
    try {
      const r = await fetchImpl(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }, { timeout, label });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) return j;
      const e = j.error || {};
      const transient = r.status >= 500 || r.status === 429 || [1, 2, 4, 17, 32, 613].includes(e.code);
      last = new MetaError(`${label || path} failed (${r.status}${e.code ? `, code ${e.code}${e.error_subcode ? "/" + e.error_subcode : ""}` : ""}): ${explainMetaError(e.code, e.error_user_msg || e.message || JSON.stringify(j).slice(0, 200))}`, { status: r.status, code: e.code, subcode: e.error_subcode, transient });
      if (!transient || a === retries) throw last;
    } catch (err) {
      last = err;
      if (err instanceof MetaError && !err.transient) throw err;
      if (a === retries) throw err;
    }
    await sleep(1500 * (a + 1));
  }
  throw last;
}

// ---------------------------------------------------------------- Facebook
export async function postPhotosToFacebook({ imageUrls, caption = "", altTexts = [], env, fetchImpl = xfetch }) {
  if (!env.FB_PAGE_ID || !env.FB_PAGE_ACCESS_TOKEN) return { status: "not_configured", note: "Facebook Page not configured" };
  const urls = (imageUrls || []).filter(https);
  if (!urls.length || urls.length !== (imageUrls || []).length) throw new Error("Facebook photo posts need public HTTPS image URLs.");
  if (urls.length > MAX_CAROUSEL) throw new Error(`Facebook multi-photo posts are limited to ${MAX_CAROUSEL} photos here.`);
  const page = encodeURIComponent(env.FB_PAGE_ID);
  let postId;
  if (urls.length === 1) {
    const r = await graph(env, "fb", `/${page}/photos`, { label: "Facebook photo", fetchImpl, body: { url: urls[0], caption, published: true, ...(altTexts[0] ? { alt_text_custom: altTexts[0].slice(0, 400) } : {}) } });
    postId = r.post_id || r.id;
  } else {
    const ids = [];
    for (let i = 0; i < urls.length; i++) {
      const r = await graph(env, "fb", `/${page}/photos`, { label: `Facebook photo ${i + 1}/${urls.length}`, fetchImpl, body: { url: urls[i], published: false, temporary: true, ...(altTexts[i] ? { alt_text_custom: altTexts[i].slice(0, 400) } : {}) } });
      if (!r.id) throw new Error(`Facebook photo ${i + 1} returned no id.`);
      ids.push(r.id);
    }
    const r = await graph(env, "fb", `/${page}/feed`, { label: "Facebook multi-photo post", fetchImpl, body: { message: caption, attached_media: ids.map((media_fbid) => ({ media_fbid })) } });
    postId = r.id;
  }
  if (!postId) throw new Error("Facebook returned no post id.");
  const meta = await graph(env, "fb", `/${encodeURIComponent(postId)}`, { method: "GET", query: { fields: "permalink_url" }, label: "Facebook permalink", fetchImpl, retries: 0 }).catch(() => ({}));
  const url = meta.permalink_url ? (String(meta.permalink_url).startsWith("http") ? meta.permalink_url : `https://www.facebook.com${meta.permalink_url}`) : `https://www.facebook.com/${postId}`;
  return { status: "posted", id: postId, url, note: null };
}

// --------------------------------------------------------------- Instagram
async function waitContainer(env, id, { fetchImpl, pollMs, maxPolls }) {
  let last = "";
  for (let n = 0; n < maxPolls; n++) {
    const j = await graph(env, "ig", `/${encodeURIComponent(id)}`, { method: "GET", query: { fields: "status_code,status" }, label: "Instagram container status", fetchImpl, retries: 1 }).catch(() => null);
    const code = String(j?.status_code || "").toUpperCase();
    if (code === "FINISHED" || code === "PUBLISHED") return "finished";
    if (code === "ERROR" || code === "EXPIRED") throw new Error(`Instagram could not process the media: ${j?.status || code} (container ${id})`);
    last = code || "processing";
    if (n < maxPolls - 1) await sleep(pollMs);
  }
  return last || "processing";
}

async function publishIg(env, userId, containerId, { fetchImpl }) {
  const r = await graph(env, "ig", `/${userId}/media_publish`, { label: "Instagram publish", fetchImpl, body: { creation_id: containerId } });
  if (!r.id) throw new Error("Instagram media_publish returned no media id.");
  const meta = await graph(env, "ig", `/${encodeURIComponent(r.id)}`, { method: "GET", query: { fields: "permalink" }, label: "Instagram permalink", fetchImpl, retries: 0 }).catch(() => ({}));
  return { status: "posted", id: r.id, mediaId: r.id, containerId, url: meta.permalink || null, note: null };
}

export async function postImageToInstagram({ imageUrl, caption = "", altText = "", env, fetchImpl = xfetch, pollMs = Number(env.IG_POLL_MS || 3000), maxPolls = Number(env.IG_MAX_POLLS || 20) }) {
  if (!env.IG_USER_ID || !env.IG_ACCESS_TOKEN) return { status: "not_configured", note: "Instagram account not configured" };
  if (!https(imageUrl)) throw new Error("Instagram needs a public HTTPS image URL.");
  const user = encodeURIComponent(env.IG_USER_ID);
  const c = await graph(env, "ig", `/${user}/media`, { label: "Instagram image container", fetchImpl, body: { image_url: imageUrl, caption: caption.slice(0, 2200), ...(altText ? { alt_text: altText.slice(0, 1000) } : {}) } });
  if (!c.id) throw new Error("Instagram image container returned no id.");
  const st = await waitContainer(env, c.id, { fetchImpl, pollMs, maxPolls });
  if (st !== "finished") return { status: "processing", id: null, containerId: c.id, url: null, note: `Still processing on Instagram (${st}); container ${c.id}. Retry to publish.` };
  return publishIg(env, user, c.id, { fetchImpl });
}

export async function postCarouselToInstagram({ imageUrls, caption = "", altTexts = [], env, fetchImpl = xfetch, pollMs = Number(env.IG_POLL_MS || 3000), maxPolls = Number(env.IG_MAX_POLLS || 20) }) {
  if (!env.IG_USER_ID || !env.IG_ACCESS_TOKEN) return { status: "not_configured", note: "Instagram account not configured" };
  const urls = imageUrls || [];
  if (urls.length < 2 || urls.length > MAX_CAROUSEL) throw new Error(`Instagram carousels need 2-${MAX_CAROUSEL} images (got ${urls.length}).`);
  if (!urls.every(https)) throw new Error("Instagram needs public HTTPS image URLs.");
  const user = encodeURIComponent(env.IG_USER_ID);
  const children = [];
  for (let i = 0; i < urls.length; i++) {
    const c = await graph(env, "ig", `/${user}/media`, { label: `Instagram carousel item ${i + 1}/${urls.length}`, fetchImpl, body: { image_url: urls[i], is_carousel_item: true, ...(altTexts[i] ? { alt_text: altTexts[i].slice(0, 1000) } : {}) } });
    if (!c.id) throw new Error(`Instagram carousel item ${i + 1} returned no id.`);
    children.push(c.id);
  }
  for (const id of children) { const st = await waitContainer(env, id, { fetchImpl, pollMs, maxPolls }); if (st !== "finished") return { status: "processing", id: null, containerId: id, url: null, note: `Carousel item still processing (${st}). Retry to publish.` }; }
  const parent = await graph(env, "ig", `/${user}/media`, { label: "Instagram carousel container", fetchImpl, body: { media_type: "CAROUSEL", children: children.join(","), caption: caption.slice(0, 2200) } });
  if (!parent.id) throw new Error("Instagram carousel container returned no id.");
  const st = await waitContainer(env, parent.id, { fetchImpl, pollMs, maxPolls });
  if (st !== "finished") return { status: "processing", id: null, containerId: parent.id, url: null, note: `Carousel still processing (${st}); container ${parent.id}. Retry to publish.` };
  return publishIg(env, user, parent.id, { fetchImpl });
}
