// Worker modules: photos, writer (Gemini + fallback), reel layout, Cloudinary, cleanup. No network.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findPhoto } from "../worker/engine/photos.mjs";
import { writeContent, buildWriterPrompt } from "../worker/engine/writer.mjs";
import { layoutScenes, SCENE_MIN } from "../worker/engine/reel.mjs";
import { uploadFile, destroyAsset, cloudinarySignature } from "../netlify/lib/cloud.mjs";
import { kickerFor, wantsPhoto } from "../worker/run.mjs";
import { cleanupAssets } from "../netlify/lib/engine.mjs";
import { createStore, memoryBlobs } from "../netlify/lib/store.mjs";
import { EVERGREEN } from "../netlify/lib/evergreen.mjs";
import { BRANDS } from "../netlify/lib/brands.mjs";
import { validateContent } from "../netlify/lib/spec.mjs";

let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const jpeg = Buffer.alloc(9000, 7);
const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, arrayBuffer: async () => jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.length) });

await ok("photos: no keys -> null; Pexels first, Pixabay second; unused photo chosen; credits kept", async () => {
  assert.equal(await findPhoto("invoice", { env: {}, fetchImpl: async () => { throw new Error("must not call"); } }), null);
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(url);
    if (url.includes("api.pexels.com")) return res({ photos: [1, 2, 3].map((id) => ({ id, photographer: "Ada", src: { portrait: `https://img.test/p${id}.jpg` } })) });
    return res({});
  };
  const used = new Set();
  const a = await findPhoto("small business owner", { env: { PEXELS_API_KEY: "k" }, seed: "s1", used, fetchImpl });
  assert.match(a.dataUri, /^data:image\/jpeg;base64,/); assert.equal(a.credit, "Photo by Ada on Pexels"); assert.equal(used.size, 1);
  assert.ok(urls[0].includes("orientation=portrait") && urls[0].includes("small%20business%20owner"));
  const b = await findPhoto("small business owner", { env: { PEXELS_API_KEY: "k" }, seed: "s1", used, fetchImpl }), c = await findPhoto("small business owner", { env: { PEXELS_API_KEY: "k" }, seed: "s1", used, fetchImpl });
  assert.equal(new Set([a.id, b.id, c.id]).size, 3, "never the same photo twice in one run");
  assert.equal(await findPhoto("x", { env: { PEXELS_API_KEY: "k" }, seed: "s", used, fetchImpl }), null, "all used -> null, design falls back to the pattern");
  const px = async (url) => url.includes("pixabay") ? (url.includes("q=zzz") ? res({ hits: [] }) : res({ hits: [{ id: 9, user: "Bo", largeImageURL: "https://img.test/x.jpg" }] })) : url.includes("pexels") ? res({ photos: [] }) : res({});
  const f = await findPhoto("zzz", { env: { PEXELS_API_KEY: "k", PIXABAY_API_KEY: "p" }, seed: "s", fallback: ["laptop"], fetchImpl: px });
  assert.equal(f.credit, "Image by Bo from Pixabay"); assert.equal(f.query, "laptop", "retries with the fallback query");
  const broken = async () => { throw new Error("down"); };
  assert.equal(await findPhoto("x", { env: { PEXELS_API_KEY: "k" }, fetchImpl: broken }), null, "provider outage never throws");
});

await ok("writer: prompt carries brand facts, rules and format schema; Gemini reply is repaired; failures fall back to the tips", async () => {
  const idea = { ...EVERGREEN.kleanledger[0], id: "i" };
  for (const f of ["image", "carousel", "reel"]) {
    const p = buildWriterPrompt("kleanledger", idea, f);
    assert.ok(p.includes("KleanLedger") && p.includes("₦8,000") && p.includes("Never invent statistics") && p.includes(idea.points[0]));
  }
  assert.match(buildWriterPrompt("zeecomedia", EVERGREEN.zeecomedia[6], "reel"), /"scenes"/); assert.match(buildWriterPrompt("zeecomedia", EVERGREEN.zeecomedia[0], "carousel"), /CAROUSEL of 6-7 slides/);
  const gem = { title: "Invoice must-haves", caption: "Is your invoice complete? Swipe.", hashtags: ["#Invoices", "getpaid"], slides: [{ kind: "cover", headline: "5 invoice must-haves", body: "Check yours" }, { kind: "point", headline: "Business details", body: "" }, { kind: "point", headline: "Invoice number" }, { kind: "point", headline: "Itemised work" }, { kind: "steps", headline: "Payment", items: ["Due date", "Account details"] }] };
  const r = await writeContent({ brand: "kleanledger", idea, format: "carousel", hasAi: () => true, llm: async () => ({ data: gem, model: "gemini-test" }) });
  assert.match(r.aiProvider, /gemini-test/); assert.equal(r.spec.slides[0].kind, "cover"); assert.equal(r.spec.slides.at(-1).kind, "cta"); assert.ok(r.spec.hashtags.includes("invoices"));
  const bad = await writeContent({ brand: "kleanledger", idea, format: "carousel", hasAi: () => true, llm: async () => ({ data: { nonsense: true }, model: "m" }) });
  assert.ok(bad.spec.slides.length >= 5 && /repaired/.test(bad.aiProvider) && bad.note);
  const boom = await writeContent({ brand: "zeecomedia", idea: { ...EVERGREEN.zeecomedia[6], id: "z" }, format: "reel", hasAi: () => true, llm: async () => { throw new Error("quota exceeded"); } });
  assert.equal(boom.aiProvider, "fallback"); assert.match(boom.note, /quota exceeded/); assert.equal(boom.spec.scenes[0].kind, "hook"); assert.equal(boom.spec.scenes.at(-1).kind, "cta");
  const none = await writeContent({ brand: "zeecomedia", idea: { ...EVERGREEN.zeecomedia[1], id: "z2" }, format: "image", hasAi: () => false });
  assert.equal(none.aiProvider, "none"); assert.equal(none.spec.slides.length, 1); assert.match(none.note, /No GEMINI_API_KEY/);
});

await ok("reel timeline: scenes last as long as their narration, minimums apply, voice starts just after the scene", () => {
  const scenes = [{ kind: "hook" }, { kind: "point" }, { kind: "steps" }, { kind: "cta" }];
  const a = layoutScenes(scenes, [1.5, 5.2, 2, 2]);
  assert.equal(a.scenes[0].duration, SCENE_MIN.hook); assert.equal(a.scenes[1].duration, 5.7); assert.equal(a.scenes[2].duration, SCENE_MIN.steps);
  assert.equal(a.scenes[0].start, 0); assert.equal(a.scenes[1].start, a.scenes[0].duration); assert.ok(Math.abs(a.scenes[1].voiceStart - (a.scenes[1].start + 0.12)) < 1e-9);
  assert.ok(Math.abs(a.durationSec - a.scenes.reduce((s, x) => s + x.duration, 0)) < 1e-9);
  const long = layoutScenes(Array.from({ length: 7 }, () => ({ kind: "point" })), Array(7).fill(9), { maxTotal: 48 });
  assert.ok(long.durationSec <= 48.01, long.durationSec);
  assert.equal(layoutScenes([{ kind: "hook" }], []).scenes[0].duration, SCENE_MIN.hook);
});

await ok("cloudinary: signature is sha1 of sorted params + secret; upload and delete; local dry-run mode", async () => {
  assert.equal(cloudinarySignature({ timestamp: "1", public_id: "a", folder: "f" }, "sec"), (await import("node:crypto")).createHash("sha1").update("folder=f&public_id=a&timestamp=1sec").digest("hex"));
  const env = { CLOUDINARY_CLOUD_NAME: "demo", CLOUDINARY_API_KEY: "key", CLOUDINARY_API_SECRET: "sec" };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cl-")), file = path.join(tmp, "a.jpg"); fs.writeFileSync(file, jpeg);
  let seen;
  const up = await uploadFile(file, { folder: "kleanledger/posts", publicId: "item-s1", kind: "image", env, fetchImpl: async (url, init) => { seen = { url, init }; return res({ secure_url: "https://res.cloudinary.com/demo/image/upload/v1/kleanledger/posts/item-s1.jpg", public_id: "kleanledger/posts/item-s1" }); } });
  assert.equal(seen.url, "https://api.cloudinary.com/v1_1/demo/image/upload"); assert.equal(up.publicId, "kleanledger/posts/item-s1");
  const fd = seen.init.body; assert.equal(fd.get("folder"), "kleanledger/posts"); assert.equal(fd.get("invalidate"), "true"); assert.equal(fd.get("api_key"), "key");
  assert.equal(fd.get("signature"), cloudinarySignature({ folder: "kleanledger/posts", invalidate: "true", public_id: "item-s1", timestamp: fd.get("timestamp") }, "sec"));
  await assert.rejects(uploadFile(file, { folder: "f", publicId: "p", env, fetchImpl: async () => res({ error: { message: "Invalid signature" } }, 400) }), /Invalid signature/);
  await assert.rejects(uploadFile(file, { folder: "f", publicId: "p", env: {} }), /Cloudinary secrets are not set/);
  const local = await uploadFile(file, { folder: "kleanledger/posts", publicId: "x", kind: "image", env: { LOCAL_UPLOAD_DIR: tmp } });
  assert.ok(local.url.startsWith("file://") && fs.existsSync(local.url.slice(7)));
  assert.equal(await destroyAsset("kleanledger/posts/item-s1", "image", { env, fetchImpl: async (u, i) => (assert.match(u, /image\/destroy$/), res({ result: "ok" })) }), "ok");
  assert.equal(await destroyAsset("gone", "video", { env, fetchImpl: async () => res({ result: "not found" }) }), "not found");
  await assert.rejects(destroyAsset("x", "image", { env, fetchImpl: async () => res({ result: "error" }, 400) }), /delete failed/);
});

await ok("cleanup: media of posts older than 3 days is deleted once; failures retry; unposted items untouched", async () => {
  const store = createStore(memoryBlobs()), now = Date.parse("2026-12-24T12:00:00Z"), D = 864e5;
  const mk = (id, status, ageDays, extra = {}) => ({ id, brand: "kleanledger", status, scheduledAt: new Date(now - ageDays * D).toISOString(), postedAt: new Date(now - ageDays * D).toISOString(), assets: { images: [{ publicId: `${id}-1` }, { publicId: `${id}-2` }], video: null, cover: null }, ...extra });
  await store.putItem(mk("old", "posted", 5)); await store.putItem(mk("fresh", "posted", 1)); await store.putItem(mk("ready", "ready", 9)); await store.putItem(mk("done", "posted", 6, { assetsDeleted: true }));
  await store.putItem(mk("reel", "posted", 5, { assets: { images: [], video: { publicId: "reel-v" }, cover: { publicId: "reel-c" } } }));
  const killed = [];
  assert.equal(await cleanupAssets({ store, now, destroy: async (id, kind) => killed.push(`${kind}:${id}`) }), 2);
  assert.deepEqual(killed.sort(), ["image:old-1", "image:old-2", "image:reel-c", "video:reel-v"]);
  assert.equal((await store.getItem("old")).assetsDeleted, true); assert.ok(!(await store.getItem("fresh")).assetsDeleted && !(await store.getItem("ready")).assetsDeleted);
  assert.equal(await cleanupAssets({ store, now, destroy: async () => assert.fail("already cleaned") }), 0);
  await store.updateItem("fresh", () => ({ postedAt: new Date(now - 4 * D).toISOString() }));
  assert.equal(await cleanupAssets({ store, now, destroy: async () => { throw new Error("cloudinary down"); } }), 0);
  assert.ok(!(await store.getItem("fresh")).assetsDeleted, "a failed delete is retried next time");
});

await ok("run helpers: carousel label is '<n> tips'; only photo-friendly layouts request photos", () => {
  const car = validateContent({}, { brand: "kleanledger", format: "carousel", idea: EVERGREEN.kleanledger[0] });
  assert.equal(kickerFor(car, BRANDS.kleanledger), "5 tips");
  const img = validateContent({}, { brand: "zeecomedia", format: "image", idea: EVERGREEN.zeecomedia[1] });
  assert.equal(kickerFor(img, BRANDS.zeecomedia), "Website tips");
  for (const k of ["cover", "point", "quote", "hook"]) assert.ok(wantsPhoto(k), k);
  for (const k of ["steps", "stat", "myth", "cta"]) assert.ok(!wantsPhoto(k), k);
});

console.log(`\nworker-test: ${n} passed`);
