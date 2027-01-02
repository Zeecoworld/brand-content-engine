// Render a set of preview slides for both brands (design check, no keys needed).
//   node tools/preview-stills.mjs [outDir] [photo.jpg]
import fs from "node:fs";
import path from "node:path";
import { prepareFonts } from "../engine/assets.mjs";
import { BRANDS } from "../../netlify/lib/brands.mjs";
import { EVERGREEN } from "../../netlify/lib/evergreen.mjs";
import { validateContent } from "../../netlify/lib/spec.mjs";

const outDir = path.resolve(process.argv[2] || "work/preview"); fs.mkdirSync(outDir, { recursive: true });
const photoPath = process.argv[3];
const photo = photoPath && fs.existsSync(photoPath) ? `data:image/jpeg;base64,${fs.readFileSync(photoPath).toString("base64")}` : null;
const pub = path.resolve("work/public"); prepareFonts(pub);
const { bundle } = await import("@remotion/bundler");
const { renderStill, selectComposition } = await import("@remotion/renderer");
const browserExecutable = process.env.BROWSER_EXECUTABLE || undefined, chromiumOptions = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.resolve("remotion/index.jsx"), publicDir: pub, outDir: path.resolve("work/bundle") });
const toBrand = (b) => ({ id: b.id, name: b.name, site: b.site, handle: b.handle, theme: b.theme });

const jobs = [];
const add = (brandId, name, slide, extra = {}) => jobs.push({ brandId, name, props: { brand: toBrand(BRANDS[brandId]), slide, index: 0, total: 1, photo, mode: "image", kicker: "Tip", ...extra } });
const S = (o) => ({ kind: "point", num: null, headline: "", body: "", items: [], stat: null, photoQuery: null, ...o });

const kl = validateContent({}, { brand: "kleanledger", format: "carousel", idea: EVERGREEN.kleanledger[0] });
kl.slides.forEach((s, i) => jobs.push({ brandId: "kleanledger", name: `kl-carousel-${i + 1}`, props: { brand: toBrand(BRANDS.kleanledger), slide: s, index: i, total: kl.slides.length, photo, mode: "carousel", kicker: "5 tips" } }));
add("kleanledger", "kl-image-tip", S({ headline: "Stop saying “I’ll pay you soon”", body: "Agree the payment date in writing before you start work." }), { kicker: "Get paid faster" });
add("kleanledger", "kl-image-myth", S({ kind: "myth", headline: "Myth or fact?", items: ["Myth: “Regular clients don’t need invoices.”", "Fact: every job needs an invoice, even for friends and repeat clients"] }));
add("kleanledger", "kl-stat", S({ kind: "stat", headline: "The subscription", stat: { value: "₦8,000", label: "per month, everything in one place" }, body: "Create invoices, track payments, keep receipts." }), { mode: "carousel", total: 3, index: 1 });
const zc = validateContent({}, { brand: "zeecomedia", format: "carousel", idea: EVERGREEN.zeecomedia[0] });
zc.slides.forEach((s, i) => { if ([0, 1, 6].includes(i)) jobs.push({ brandId: "zeecomedia", name: `zc-carousel-${i + 1}`, props: { brand: toBrand(BRANDS.zeecomedia), slide: s, index: i, total: zc.slides.length, photo, mode: "carousel", kicker: "5 signs" } }); });
add("zeecomedia", "zc-image-tip", S({ headline: "Your website has 5 seconds", body: "Your homepage must say what you do, who it is for and what to do next, within seconds." }), { kicker: "Website tips" });
add("zeecomedia", "zc-steps", S({ kind: "steps", headline: "Before you hire a web designer", items: ["Your logo and brand colours", "What you sell or offer", "Websites you like", "Your contact details and links"] }), { mode: "carousel", total: 4, index: 1 });
add("zeecomedia", "zc-quote", S({ kind: "quote", headline: "A website is a salesperson that never sleeps.", body: "Zeecomedia" }));

for (const j of jobs) {
  const composition = await selectComposition({ serveUrl, id: "PostSlide", inputProps: j.props, browserExecutable, chromiumOptions });
  await renderStill({ composition, serveUrl, output: path.join(outDir, `${j.name}.jpg`), imageFormat: "jpeg", jpegQuality: 92, inputProps: j.props, browserExecutable, chromiumOptions });
  console.log("rendered", j.name);
}
