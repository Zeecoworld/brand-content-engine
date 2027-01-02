// Local preview of the whole app (no Netlify needed): serves public/, runs the
// real function handlers on an in-memory store, and (with --seed) fills it with
// a day of planned/ready/posted content so the UI can be tried.
//   node tools/dev-server.mjs [--seed] [--port 8888]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createStore, memoryBlobs, useStore } from "../netlify/lib/store.mjs";
import { planAll } from "../netlify/lib/engine.mjs";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]) || 8888;
process.env.URL = `http://localhost:${port}`; process.env.WORKER_SECRET ||= "dev";
const store = createStore(memoryBlobs()); useStore(store);
const mediaDir = path.resolve("worker/work/out");

const H = {
  "/api/ideas": () => import("../netlify/functions/ideas.mjs"), "/api/queue": () => import("../netlify/functions/queue.mjs"),
  "/api/brands": () => import("../netlify/functions/brands.mjs"), "/api/queue-status": () => import("../netlify/functions/queue-status.mjs"),
  "/.netlify/functions/refresh-background": () => import("../netlify/functions/refresh-background.mjs"),
  "/.netlify/functions/post-item-background": () => import("../netlify/functions/post-item-background.mjs"),
};

if (process.argv.includes("--seed")) {
  const now = Date.now();
  await planAll({ store, dispatch: async () => {}, now: now - 6 * 3600000 });
  const items = await store.listItems();
  const media = (f) => (fs.existsSync(path.join(mediaDir, f)) ? `/media/${f}` : null);
  const klImgs = [1, 2, 3, 4, 5, 6, 7].map((i) => media(`kleanledger/posts/kleanledger-2026-12-24-afternoon-s${i}.jpg`)).filter(Boolean);
  let k = 0;
  for (const it of items) {
    const t = Date.parse(it.scheduledAt), past = t < now;
    const mk = (patch) => store.updateItem(it.id, () => patch);
    const fakeAssets = it.format === "reel" ? { images: [], video: { url: media("kleanledger/reels/kleanledger-2026-12-24-midday.mp4") || "https://example.com/x.mp4" }, cover: { url: media("kleanledger/reels/kleanledger-2026-12-24-midday-cover.jpg") } } : { images: (klImgs.length ? klImgs : []).slice(0, it.format === "carousel" ? 7 : 1).map((url) => ({ url })), video: null, cover: null };
    const caps = { facebook: `${it.idea.hook}\n\nTry ${it.brand}: https://example.com`, instagram: `${it.idea.hook}\n\nLink in bio.` };
    if (past && k % 5 === 4) await mk({ status: "failed", error: "Instagram: code 190, the access token expired or was revoked; generate a new long-lived Page token.", assets: fakeAssets, captions: caps, platforms: { facebook: { status: "posted" }, instagram: { status: "failed", error: "token expired" } } });
    else if (past) await mk({ status: "posted", assets: fakeAssets, captions: caps, platforms: { facebook: { status: "posted", url: "https://facebook.com" }, instagram: { status: "posted", url: "https://instagram.com" } } });
    else if (t < now + 4 * 3600000) await mk({ status: "ready", assets: fakeAssets, captions: caps, spec: { title: it.idea.title, slides: [{}, {}, {}] } });
    else if (t < now + 9 * 3600000) await mk({ status: "rendering", stage: "photos", detail: "Finding photos" });
    k++;
  }
  console.log(`seeded ${items.length} items`);
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://localhost:${port}`);
    if (u.pathname.startsWith("/media/")) { const f = path.join(mediaDir, u.pathname.slice(7)); if (fs.existsSync(f)) { res.writeHead(200, { "content-type": f.endsWith(".mp4") ? "video/mp4" : "image/jpeg" }); return fs.createReadStream(f).pipe(res); } res.writeHead(404); return res.end(); }
    if (H[u.pathname]) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = new Request(u, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const out = await (await H[u.pathname]()).default(r);
      if (!out) { res.writeHead(202); return res.end(); }
      res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(Buffer.from(await out.arrayBuffer()));
    }
    let f = path.join("public", u.pathname === "/" ? "index.html" : u.pathname);
    if (!f.startsWith("public") || !fs.existsSync(f)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" }[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  } catch (e) { console.error(e); res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: String(e.message) })); }
}).listen(port, () => console.log(`http://localhost:${port}`));
