// Facebook + Instagram posting for images, carousels and reels, per brand. Mocked Graph API.
import assert from "node:assert/strict";
import { postPhotosToFacebook, postImageToInstagram, postCarouselToInstagram, explainMetaError, MetaError } from "../netlify/lib/meta.mjs";
import { postItem, summarisePlatforms } from "../netlify/lib/poster.mjs";
import { brandEnv } from "../netlify/lib/brands.mjs";

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
const ENV = { KL_FB_PAGE_ID: "PAGE_KL", KL_FB_PAGE_ACCESS_TOKEN: "tokKL", KL_IG_USER_ID: "IG_KL", ZC_FB_PAGE_ID: "PAGE_ZC", ZC_FB_PAGE_ACCESS_TOKEN: "tokZC", ZC_IG_USER_ID: "IG_ZC", IG_POLL_MS: "1", FB_POLL_MS: "1" };
const IMG = (i) => `https://res.cloudinary.com/demo/image/upload/p${i}.jpg`;

// A small fake Graph: records calls, lets tests fail specific endpoints.
function fakeGraph({ failOn = null, igStatuses = ["FINISHED"] } = {}) {
  const log = []; let seq = 0, polls = 0;
  const fetchImpl = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : {};
    const path = url.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+/, "").split("?")[0];
    log.push({ path, method: init.method || "GET", body, auth: init.headers?.Authorization });
    if (failOn && failOn.test(path)) return res(400, { error: { code: 190, message: "Error validating access token" } });
    if (/\/photos$/.test(path)) return res(200, body.published === false ? { id: `ph${++seq}` } : { id: "ph_single", post_id: "PAGE_KL_9001" });
    if (/\/feed$/.test(path)) return res(200, { id: "PAGE_KL_9002" });
    if (/\/PAGE_.*_90\d\d$/.test(path)) return res(200, { permalink_url: `/PAGE_KL/posts/${path.slice(-4)}` });
    if (/\/media$/.test(path)) return res(200, { id: `c${++seq}` });
    if (/\/media_publish$/.test(path)) return res(200, { id: "IGMEDIA1" });
    if (/\/IGMEDIA1$/.test(path)) return res(200, { permalink: "https://www.instagram.com/p/XYZ/" });
    if (/\/c\d+$/.test(path)) return res(200, { status_code: igStatuses[Math.min(polls++, igStatuses.length - 1)] });
    return res(404, { error: { message: "unexpected " + path } });
  };
  return { fetchImpl, log };
}

await ok("Facebook: one photo posts directly; several photos upload unpublished then attach to one feed post", async () => {
  const env = brandEnv("kleanledger", ENV);
  const g1 = fakeGraph();
  const one = await postPhotosToFacebook({ imageUrls: [IMG(1)], caption: "Hello", altTexts: ["alt one"], env, fetchImpl: g1.fetchImpl });
  assert.equal(one.status, "posted"); assert.equal(one.id, "PAGE_KL_9001");
  assert.equal(g1.log[0].path, "/PAGE_KL/photos"); assert.deepEqual(g1.log[0].body, { url: IMG(1), caption: "Hello", published: true, alt_text_custom: "alt one" });
  assert.equal(g1.log[0].auth, "Bearer tokKL"); assert.equal(one.url, "https://www.facebook.com/PAGE_KL/posts/9001");
  const g2 = fakeGraph();
  const many = await postPhotosToFacebook({ imageUrls: [IMG(1), IMG(2), IMG(3)], caption: "Swipe", env, fetchImpl: g2.fetchImpl });
  assert.equal(many.status, "posted");
  const uploads = g2.log.filter((l) => l.path.endsWith("/photos")); assert.equal(uploads.length, 3);
  assert.ok(uploads.every((u) => u.body.published === false && u.body.temporary === true));
  const feed = g2.log.find((l) => l.path.endsWith("/feed"));
  assert.deepEqual(feed.body.attached_media, [{ media_fbid: "ph1" }, { media_fbid: "ph2" }, { media_fbid: "ph3" }]); assert.equal(feed.body.message, "Swipe");
  await assert.rejects(postPhotosToFacebook({ imageUrls: ["http://insecure/x.jpg"], env, fetchImpl: g2.fetchImpl }), /HTTPS/);
  await assert.rejects(postPhotosToFacebook({ imageUrls: Array.from({ length: 11 }, (_, i) => IMG(i)), env, fetchImpl: g2.fetchImpl }), /limited to 10/);
  assert.equal((await postPhotosToFacebook({ imageUrls: [IMG(1)], env: {}, fetchImpl: g2.fetchImpl })).status, "not_configured");
});

await ok("Instagram: image and carousel containers, status polling, publish only when FINISHED", async () => {
  const env = brandEnv("zeecomedia", ENV);
  const g = fakeGraph({ igStatuses: ["IN_PROGRESS", "FINISHED"] });
  const img = await postImageToInstagram({ imageUrl: IMG(1), caption: "Cap", altText: "Alt", env, fetchImpl: g.fetchImpl, pollMs: 1 });
  assert.equal(img.status, "posted"); assert.equal(img.url, "https://www.instagram.com/p/XYZ/");
  assert.equal(g.log[0].path, "/IG_ZC/media"); assert.deepEqual(g.log[0].body, { image_url: IMG(1), caption: "Cap", alt_text: "Alt" }); assert.equal(g.log[0].auth, "Bearer tokZC");
  assert.ok(g.log.findIndex((l) => l.path.endsWith("/media_publish")) > g.log.findLastIndex((l) => /\/c\d+$/.test(l.path)), "publish after the last status poll");
  const gc = fakeGraph();
  const car = await postCarouselToInstagram({ imageUrls: [IMG(1), IMG(2), IMG(3), IMG(4)], caption: "Swipe", env, fetchImpl: gc.fetchImpl, pollMs: 1 });
  assert.equal(car.status, "posted");
  const media = gc.log.filter((l) => l.path === "/IG_ZC/media");
  assert.equal(media.length, 5); assert.ok(media.slice(0, 4).every((m) => m.body.is_carousel_item === true && m.body.image_url));
  assert.equal(media[4].body.media_type, "CAROUSEL"); assert.equal(media[4].body.children, "c1,c2,c3,c4"); assert.equal(media[4].body.caption, "Swipe");
  await assert.rejects(postCarouselToInstagram({ imageUrls: [IMG(1)], env, fetchImpl: gc.fetchImpl }), /2-10 images/);
  const stuck = await postImageToInstagram({ imageUrl: IMG(1), env, fetchImpl: fakeGraph({ igStatuses: ["IN_PROGRESS"] }).fetchImpl, pollMs: 1, maxPolls: 3 });
  assert.equal(stuck.status, "processing"); assert.match(stuck.note, /Retry/);
  await assert.rejects(postImageToInstagram({ imageUrl: IMG(1), env, fetchImpl: fakeGraph({ igStatuses: ["ERROR"] }).fetchImpl, pollMs: 1 }), /could not process/);
});

await ok("errors are explained: expired token, 4xx fails fast, 5xx is retried", async () => {
  const env = brandEnv("kleanledger", ENV);
  await assert.rejects(postPhotosToFacebook({ imageUrls: [IMG(1)], env, fetchImpl: fakeGraph({ failOn: /photos/ }).fetchImpl }), /code 190.*expired or was revoked/);
  assert.match(explainMetaError(200, "Permissions error"), /missing a permission/); assert.match(explainMetaError(368, "blocked"), /temporarily blocked/);
  let calls = 0;
  const flaky = async (url, init) => { calls++; return calls === 1 ? res(500, { error: { code: 2, message: "Service temporarily unavailable" } }) : res(200, { id: "p", post_id: "PAGE_KL_9001" }); };
  const r = await postPhotosToFacebook({ imageUrls: [IMG(1)], env, fetchImpl: flaky }); assert.equal(r.status, "posted"); assert.ok(calls >= 2);
  let c4 = 0; const denied = async () => { c4++; return res(400, { error: { code: 100, message: "Invalid parameter" } }); };
  await assert.rejects(postPhotosToFacebook({ imageUrls: [IMG(1)], env, fetchImpl: denied }), MetaError); assert.equal(c4, 1);
});

const item = (o = {}) => ({
  id: "kleanledger-2026-12-24-morning", brand: "kleanledger", format: "image", status: "ready",
  spec: { title: "T", slides: [{ headline: "Head", body: "Body" }] },
  assets: { images: [{ url: IMG(1) }] }, captions: { facebook: "FB caption https://kleanledger.com", instagram: "IG caption link in bio" },
  platforms: { facebook: { status: "pending" }, instagram: { status: "pending" } }, ...o,
});

await ok("poster: image -> both platforms with each platform's own caption; per-brand tokens", async () => {
  const g = fakeGraph();
  const r = await postItem(item(), { env: ENV, deps: { fetchImpl: g.fetchImpl } });
  assert.equal(r.status, "posted"); assert.equal(r.platforms.facebook.status, "posted"); assert.equal(r.platforms.instagram.status, "posted");
  assert.equal(g.log.find((l) => l.path === "/PAGE_KL/photos").body.caption, "FB caption https://kleanledger.com");
  assert.equal(g.log.find((l) => l.path === "/IG_KL/media").body.caption, "IG caption link in bio");
  assert.ok(g.log.every((l) => l.auth === "Bearer tokKL"), "KleanLedger posts only with KleanLedger's token");
  const z = fakeGraph();
  await postItem(item({ brand: "zeecomedia", id: "zeecomedia-2026-12-24-morning" }), { env: ENV, deps: { fetchImpl: z.fetchImpl } });
  assert.ok(z.log.every((l) => l.auth === "Bearer tokZC") && z.log.some((l) => l.path === "/PAGE_ZC/photos") && z.log.some((l) => l.path === "/IG_ZC/media"));
});

await ok("poster: carousel routes to multi-photo + IG carousel; platform failure is isolated and retry never double-posts", async () => {
  const car = item({ format: "carousel", assets: { images: [1, 2, 3, 4, 5].map((i) => ({ url: IMG(i) })) } });
  const g = fakeGraph({ failOn: /^\/IG_KL\// });
  const r = await postItem(car, { env: ENV, deps: { fetchImpl: g.fetchImpl } });
  assert.equal(r.platforms.facebook.status, "posted"); assert.equal(r.platforms.instagram.status, "failed"); assert.match(r.platforms.instagram.error, /190/);
  assert.equal(r.status, "partial");
  const g2 = fakeGraph();
  const retry = await postItem({ ...car, platforms: r.platforms }, { env: ENV, deps: { fetchImpl: g2.fetchImpl } });
  assert.equal(retry.status, "posted");
  assert.ok(!g2.log.some((l) => l.path.startsWith("/PAGE_KL")), "Facebook was already posted, so it is not posted again");
  const only = await postItem(item(), { env: ENV, only: "instagram", deps: { fetchImpl: fakeGraph().fetchImpl } });
  assert.equal(only.platforms.facebook.status, "pending"); assert.equal(only.platforms.instagram.status, "posted");
});

await ok("poster: reel uses the Reels flows; unconfigured or incomplete items fail clearly", async () => {
  const reel = item({ format: "reel", assets: { video: { url: "https://res.cloudinary.com/demo/video/upload/r.mp4", durationSec: 24 }, cover: { url: IMG(9) } } });
  const seen = [];
  const fetchImpl = async (url, init = {}) => {
    seen.push({ url, init });
    if (/rupload/.test(url)) return res(200, { success: true });
    if (/video_reels/.test(url)) return res(200, init.body && /finish/.test(String(init.body)) ? { success: true } : { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/V1" });
    if (/\/V1/.test(url)) return res(200, { status: { video_status: "ready" } });
    if (/\/IG_KL\/media_publish/.test(url)) return res(200, { id: "IGR" });
    if (/\/IG_KL\/media$/.test(url.split("?")[0])) return res(200, { id: "cont" });
    if (/\/cont/.test(url)) return res(200, { status_code: "FINISHED" });
    if (/\/IGR/.test(url)) return res(200, { permalink: "https://www.instagram.com/reel/R/" });
    return res(200, {});
  };
  const out = await postItem(reel, { env: { ...ENV, FB_UPLOAD_SOURCE: "url" }, deps: { fetchImpl, download: async () => { throw new Error("should not download in url mode"); } } });
  assert.ok(seen.some((s) => /KL|PAGE_KL\/video_reels/.test(s.url)), "facebook reel start called with the Page id");
  assert.ok(seen.some((s) => /IG_KL\/media/.test(s.url) && /REELS/.test(String(s.init.body))), "instagram reel container created");
  assert.equal(out.platforms.instagram.status, "posted");
  assert.equal((await postItem(item({ assets: { images: [] } }), { env: ENV, deps: { fetchImpl } })).status, "failed");
  assert.equal((await postItem(item({ format: "reel", assets: {} }), { env: ENV, deps: { fetchImpl } })).status, "failed");
  const none = await postItem(item(), { env: {}, deps: { fetchImpl } });
  assert.equal(none.status, "failed"); assert.ok(Object.values(none.platforms).every((p) => p.status === "not_configured"));
});

await ok("summarisePlatforms: posted / partial / waiting / failed", () => {
  const S = (f, i) => summarisePlatforms({ facebook: { status: f }, instagram: { status: i } }).status;
  assert.equal(S("posted", "posted"), "posted"); assert.equal(S("posted", "skipped"), "posted"); assert.equal(S("posted", "not_configured"), "posted");
  assert.equal(S("posted", "failed"), "partial"); assert.equal(S("failed", "failed"), "failed"); assert.equal(S("posted", "processing"), "partial");
  assert.equal(S("skipped", "processing"), "ready"); assert.equal(S("not_configured", "not_configured"), "failed"); assert.equal(S("skipped", "skipped"), "failed");
});

console.log(`\nposting-test: ${n} passed`);
