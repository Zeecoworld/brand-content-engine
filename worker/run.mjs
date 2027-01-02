// run.mjs, the render worker (runs in GitHub Actions on `render-content`).
// For every item in PAYLOAD: write the content (Gemini, or the idea's tips),
// fetch stock photos, render with Remotion (JPEG slides, or an MP4 reel with
// voiceover + music), upload to Cloudinary and report to Netlify. One item
// failing never stops the others.
//
// PAYLOAD: {"items":[{"id","brand","format","idea","theme","link"}]}
// Env: GEMINI_API_KEY, PEXELS_API_KEY and/or PIXABAY_API_KEY (optional),
//      CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET, NETLIFY_URL, WORKER_SECRET,
//      BROWSER_EXECUTABLE (optional), RENDER_CONCURRENCY, RENDER_GL.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { brandById } from "../netlify/lib/brands.mjs";
import { buildCaptions } from "../netlify/lib/spec.mjs";
import { xfetch } from "../netlify/lib/llm.mjs";
import { writeContent } from "./engine/writer.mjs";
import { findPhoto } from "./engine/photos.mjs";
import { pickStyle, dressSlide } from "../netlify/lib/variety.mjs";
import { synthSfx } from "./engine/sfx.mjs";
import { layoutScenes } from "./engine/reel.mjs";
import { prepareFonts } from "./engine/assets.mjs";
import { uploadFile } from "../netlify/lib/cloud.mjs";
import { voiceShots, synthShot, assembleWav, silentPcm, estimateSpeechSec } from "./engine/tts.mjs";
import { synthMusic, encodeWav } from "./engine/audio.mjs";

const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
const brandProps = (brand, theme) => ({ id: brand.id, name: brand.name, site: brand.site, handle: brand.handle, theme: theme || brand.theme });

/** Slide label: "5 tips" for tip carousels, otherwise the content pillar. */
export function kickerFor(spec, brand) {
  const points = (spec.slides || []).filter((s) => s.kind === "point").length;
  if (spec.format === "carousel" && points >= 3) return `${points} tips`;
  return (brand.pillars.find((p) => p.id === spec.pillar)?.label || "Tip");
}
/** Which slides/scenes get a stock photo: text-heavy layouts stay on the clean branded pattern. */
export const wantsPhoto = (kind) => ["cover", "point", "quote", "hook"].includes(kind);

const serverBase = () => process.env.NETLIFY_URL;
async function report(id, patch) {
  if (!serverBase()) return false;
  try {
    const r = await xfetch(`${serverBase()}/api/queue-status`, { method: "POST", headers: { "content-type": "application/json", "x-worker-secret": process.env.WORKER_SECRET || "" }, body: JSON.stringify({ id, ...patch }) }, { timeout: 30000, label: "Status update" });
    if (!r.ok) console.warn(`Status update refused (${r.status}). ${r.status === 403 ? "WORKER_SECRET in GitHub does not match Netlify." : r.status === 400 ? "Netlify does not know this item (was it removed?)." : ""}`);
    return r.ok;
  } catch (e) { console.warn("Status update failed:", e.message); return false; }
}

let rendererPromise = null;
const renderer = () => (rendererPromise ||= Promise.all([import("@remotion/bundler"), import("@remotion/renderer")]).then(([b, r]) => ({ ...b, ...r })));
const browserExecutable = () => process.env.BROWSER_EXECUTABLE || undefined;
const glModes = () => [...new Set([process.env.RENDER_GL || null, "swangle"])];
async function withGl(fn) {
  let last;
  for (const gl of glModes()) {
    try { return await fn(gl ? { gl } : {}); } catch (e) { last = e; console.warn(`Render with gl=${gl || "default"} failed: ${String(e.message).slice(0, 160)}`); }
  }
  throw last;
}
const concurrency = () => Math.max(1, Math.min(Number(process.env.RENDER_CONCURRENCY || 2), os.cpus().length));

async function bundleWith(publicDir, outDir) {
  const { bundle } = await renderer();
  return bundle({ entryPoint: path.resolve("remotion/index.jsx"), publicDir, outDir });
}

async function gatherPhotos(items, brand, seed, used) {
  const credits = [];
  const out = [];
  for (const it of items) {
    if (!wantsPhoto(it.kind)) { out.push(null); continue; }
    const p = await findPhoto(it.photoQuery, { seed, used, fallback: [brand.stockFallbackQuery] });
    out.push(p?.dataUri || null);
    if (p) credits.push(p.credit);
  }
  return { photos: out, credits };
}

async function renderStills({ id, brand, bp, spec, kicker, photos, dir, serveUrl, folder }) {
  const { selectComposition, renderStill } = await renderer();
  const images = [];
  for (const [i, slide] of spec.slides.entries()) {
    const props = { brand: bp, slide, index: i, total: spec.slides.length, photo: photos[i], mode: spec.format === "carousel" ? "carousel" : "image", kicker };
    const out = path.join(dir, `slide-${i + 1}.jpg`);
    await withGl(async (chromiumOptions) => {
      const composition = await selectComposition({ serveUrl, id: "PostSlide", inputProps: props, browserExecutable: browserExecutable(), chromiumOptions });
      await renderStill({ composition, serveUrl, output: out, imageFormat: "jpeg", jpegQuality: 92, inputProps: props, browserExecutable: browserExecutable(), chromiumOptions });
    });
    const up = await uploadFile(out, { folder, publicId: `${id}-s${i + 1}`, kind: "image" });
    images.push({ url: up.url, publicId: up.publicId, w: 1080, h: 1350 });
    console.log(`  slide ${i + 1}/${spec.slides.length} -> ${up.url}`);
  }
  return images;
}

async function renderReel({ id, brand, bp, spec, photos, dir, folder, onStage, style = "classic", silent = false }) {
  const { selectComposition, renderMedia, renderStill } = await renderer();
  const pub = path.join(dir, "public"); prepareFonts(pub);
  // 1) voiceover per scene (Gemini TTS), silent fallback is labelled, never hidden
  await onStage("voice", "Recording the voiceover");
  const haveVoice = !silent && !!process.env.GEMINI_API_KEY;
  let segs, durs, ttsNote = null;
  if (haveVoice) {
    const r = await voiceShots(spec.scenes.map((s) => ({ narration: s.narration })), {}, { synth: (t) => synthShot(t, { voice: brand.tts?.voice }) });
    ({ segs, durs, ttsNote } = r);
    if (r.silentShots.length === spec.scenes.length) { console.warn("All voiceovers failed; rendering silent with on-screen text."); }
  } else { durs = spec.scenes.map((s) => estimateSpeechSec(s.narration)); segs = durs.map((d) => silentPcm(d)); ttsNote = silent ? null : "No GEMINI_API_KEY: silent reel with on-screen text."; }
  const hasVoice = haveVoice && segs.some((s) => s.some((b) => b !== 0));
  const laid = layoutScenes(spec.scenes.map((s, i) => ({ ...s, photo: photos[i] })), durs);
  fs.writeFileSync(path.join(pub, "voice.wav"), assembleWav(laid.scenes, segs, laid.durationSec));
  const music = synthMusic({ durationSec: laid.durationSec + 1, mood: "hopeful", seed: hash(id) });
  fs.writeFileSync(path.join(pub, "music.wav"), encodeWav(music.samples, music.sampleRate));
  const fx = synthSfx({ style, scenes: laid.scenes, durationSec: laid.durationSec });
  fs.writeFileSync(path.join(pub, "sfx.wav"), encodeWav(fx.samples, fx.sampleRate));
  // 2) render
  await onStage("render", "Rendering the video");
  const serveUrl = await bundleWith(pub, path.join(dir, "bundle"));
  const props = { sfx: "sfx.wav", captions: !silent, style, compare: spec.compare || null, brand: bp, scenes: laid.scenes, audio: "voice.wav", music: "music.wav", hasVoice, durationSec: laid.durationSec };
  const mp4 = path.join(dir, "reel.mp4");
  await withGl(async (chromiumOptions) => {
    const composition = await selectComposition({ serveUrl, id: "BrandReel", inputProps: props, browserExecutable: browserExecutable(), chromiumOptions });
    await renderMedia({ composition, serveUrl, codec: "h264", crf: 23, audioCodec: "aac", inputProps: props, outputLocation: mp4, browserExecutable: browserExecutable(), chromiumOptions, concurrency: concurrency() });
  });
  const cover = path.join(dir, "cover.jpg");
  await withGl(async (chromiumOptions) => {
    const composition = await selectComposition({ serveUrl, id: "BrandReel", inputProps: props, browserExecutable: browserExecutable(), chromiumOptions });
    await renderStill({ composition, serveUrl, output: cover, frame: Math.min(composition.durationInFrames - 1, Math.round((laid.scenes[0].start + 1.4) * 30)), imageFormat: "jpeg", jpegQuality: 90, inputProps: props, browserExecutable: browserExecutable(), chromiumOptions });
  });
  // 3) upload
  await onStage("upload", "Uploading");
  const video = await uploadFile(mp4, { folder, publicId: id, kind: "video" });
  const cov = await uploadFile(cover, { folder, publicId: `${id}-cover`, kind: "image" }).catch((e) => { console.warn("Cover upload failed:", e.message); return null; });
  return { video: { url: video.url, publicId: video.publicId, durationSec: Math.round(laid.durationSec * 10) / 10 }, cover: cov ? { url: cov.url, publicId: cov.publicId } : null, ttsNote };
}

export async function renderItem(it, ctx) {
  const brand = brandById(it.brand);
  if (!brand) throw new Error(`Unknown brand "${it.brand}"`);
  const bp = brandProps(brand, it.theme);
  const dir = path.resolve("work", String(it.id).replace(/\W/g, "_")); fs.mkdirSync(dir, { recursive: true });
  const folder = `${brand.id}/${it.format === "reel" ? "reels" : "posts"}`;
  const stage = (s, d) => report(it.id, { status: "rendering", stage: s, detail: d });

  await stage("write", "Writing the post");
  const { spec, aiProvider, note } = await writeContent({ brand, idea: it.idea, format: it.format });
  if (note) console.log(`  content: ${note}`);
  const captions = buildCaptions(brand, spec, { link: it.link });
  const kicker = kickerFor(spec, brand).toUpperCase();

  const style = pickStyle({ id: it.id, spec, idea: it.idea, weights: it.weights });
  spec.style = style;
  console.log(`  style: ${style}`);

  await stage("photos", "Finding photos");
  const used = ctx.usedPhotos(brand.id);
  const seed = `${it.id}`;
  const parts = it.format === "reel" ? spec.scenes : spec.slides;
  const { photos, credits } = await gatherPhotos(parts, brand, seed, used);
  console.log(`  photos: ${photos.filter(Boolean).length}/${photos.length}`);

  let assets;
  if (it.format === "reel") {
    const r = await renderReel({ id: it.id, brand, bp, spec, photos, dir, folder, onStage: stage, style });
    assets = { images: [], video: r.video, cover: r.cover };
    if (r.ttsNote) spec.warnings = [...(spec.warnings || []), r.ttsNote];
  } else if (style === "gif") {
    // Short looping MP4 (the Graph APIs do not take GIF files).
    const s = spec.slides[0];
    const scenes = [{ kind: "hook", narration: s.headline, headline: s.headline, sub: "", items: [] }, { kind: "point", narration: s.body || s.headline, headline: s.body || bp.site, sub: "", items: s.items }];
    const r = await renderReel({ id: it.id, brand, bp, spec: { ...spec, scenes }, photos: [], dir, folder, onStage: stage, style: "kinetic", silent: true });
    assets = { images: r.cover ? [{ ...r.cover, w: 720, h: 1280 }] : [], video: r.video, cover: null };
  } else {
    if (spec.format === "image") spec.slides = [dressSlide(style, spec.slides[0], it.idea)];
    await stage("render", "Rendering the images");
    const serveUrl = await ctx.stillsBundle();
    assets = { images: await renderStills({ id: it.id, brand, bp, spec, kicker, photos, dir, serveUrl, folder }), video: null, cover: null };
  }
  return { spec, captions, assets, aiProvider: `${aiProvider}${note && /Gemini failed|No GEMINI/.test(note) ? `, ${note}` : ""}`, photoCredits: credits };
}

async function main() {
  if (!process.env.PAYLOAD) throw new Error('PAYLOAD env var is not set. Expected JSON: {"items":[{"id","brand","format","idea"}]}');
  const P = JSON.parse(process.env.PAYLOAD);
  if (!Array.isArray(P.items) || !P.items.length) throw new Error("PAYLOAD.items must be a non-empty array.");
  fs.mkdirSync("work", { recursive: true });
  const usedByBrand = new Map();
  let stillsUrl = null;
  const ctx = {
    usedPhotos: (b) => { if (!usedByBrand.has(b)) usedByBrand.set(b, new Set()); return usedByBrand.get(b); },
    stillsBundle: async () => {
      if (stillsUrl) return stillsUrl;
      const pub = path.resolve("work", "stills-public"); prepareFonts(pub);
      return (stillsUrl = await bundleWith(pub, path.resolve("work", "stills-bundle")));
    },
  };
  let failures = 0;
  for (const it of P.items) {
    console.log(`\n== ${it.id} (${it.brand} ${it.format}): ${it.idea?.title}`);
    try {
      const r = await renderItem(it, ctx);
      const ok = await report(it.id, { status: "ready", ...r });
      if (!ok && serverBase()) throw new Error("Netlify did not accept the ready report");
      console.log(`  ready.`);
    } catch (e) {
      failures++;
      console.error(`  FAILED: ${e?.stack || e}`);
      await report(it.id, { status: "failed", error: String(e.message || e).slice(0, 280) });
    }
  }
  console.log(`\nDone: ${P.items.length - failures} ready, ${failures} failed.`);
  if (failures === P.items.length) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) await main();
