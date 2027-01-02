// Standalone distribution: writes one original article and publishes it to dev.to and Medium.
// Independent of the social engine; it only shares the Gemini helper and the Blobs store.
import { llmJson, xfetch } from "./llm.mjs";
import { collectSignals } from "./signals.mjs";
import { cloudinarySignature, destroyAsset } from "./cloud.mjs";

const BRANDS = {
  kl: { facts: "KleanLedger is our product for Nigerian small businesses and freelancers: invoices by form, typing or voice, pay links, automatic email reminders, payment and expense tracking, cash flow view, 7-day free trial with no card.", link: "https://kleanledger.com", cta: "Try KleanLedger free for 7 days" },
  zc: { facts: "Zeecomedia builds web and mobile apps, APIs, AI integrations, AI-assisted videos, and maintains websites.", link: "https://zeecomedia.net/#contact", cta: "Talk to Zeecomedia about your project" },
};
const BRAND_IDS = { kl: "kleanledger", zc: "zeecomedia" };
// Used only when no fresh, relevant trend is available.
const FALLBACK = {
  kl: ["how to follow up an unpaid invoice", "invoicing routine for freelancers", "tracking business expenses weekly", "small business cash flow basics", "what an invoice should show"],
  zc: ["how to scope an MVP", "website checks before launch", "reliable API integrations", "when a business needs custom software", "making a website easier on phones"],
};

export function problems(d) {
  const text = `${d?.content || ""}`, out = [];
  if (text.split(/\s+/).filter(Boolean).length < 700) out.push("under 700 words");
  if (!d?.title || d.title.length > 70) out.push("missing or long title");
  if (/[₦$£€%]|lorem ipsum|\[(your|insert|client)[^\]]*\]|our clients?\b|we have helped|guaranteed|oaicite/i.test(`${d?.title} ${text}`)) out.push("price, statistic, placeholder or unsupported claim");
  if (/\]\(|https?:\/\/(?!example\.com|localhost)/i.test(text.replace(/```[\s\S]*?```/g, ""))) out.push("contains a link");
  return out;
}

/** Best on-topic trend that has not been written about yet. */
export async function pickTrend(brand, used, { signals = collectSignals } = {}) {
  const id = BRAND_IDS[brand];
  const found = await signals(id).catch(() => ({ candidates: [] }));
  const hit = (found.candidates || []).find((c) => c.relevance > 0 && !used.includes(c.query.toLowerCase()));
  if (hit) return { query: hit.query, why: hit.insight };
  const list = FALLBACK[brand];
  const query = list.find((q) => !used.includes(q.toLowerCase())) || `${list[used.length % list.length]} (a new angle, ${new Date().toISOString().slice(0, 10)})`;
  return { query, why: "evergreen topic" };
}

async function write({ brand, query, why, titles }) {
  const b = BRANDS[brand];
  let bad = [];
  for (let a = 0; a < 3; a++) {
    const d = await llmJson(`Write an original, search-friendly article inspired by this search trend: "${query}" (${why}).
Use the trend only as the topic. Do not copy or retell any news story, and do not state facts about current events, people or companies.
If the trend does not suit the business, write about the nearest useful business problem.
Style: plain and conversational, like an experienced practitioner. Vary sentence length, use concrete everyday examples (clearly hypothetical),
take a clear point of view, and skip filler such as "in today's fast-paced world" or "in conclusion". Never claim personal experiences.
SEO: a clear title under 60 characters using the search phrase naturally, the phrase in the first paragraph, descriptive ## headings.
850-1100 words of Markdown. We are the business: ${b.facts} Mention it at most once.
No prices, percentages, statistics, client stories, guarantees, legal or tax claims, links or placeholders.
Do not reuse these titles: ${titles.slice(-40).join("; ") || "none"}
Return JSON: {"title": "", "content": "markdown without the title", "tags": ["4 short tags"], "imageSearch": "2-3 words for a stock photo"}`);
    bad = problems(d);
    if (!bad.length) return d;
  }
  throw new Error(`No safe draft: ${bad.join("; ")}`);
}

/** Landscape cover from Pixabay, copied to Cloudinary because Pixabay links expire. A missing photo never blocks publishing. */
export async function findImage(query, env) {
  const { PIXABAY_API_KEY: key, CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: ck, CLOUDINARY_API_SECRET: secret } = env;
  if (!key || !cloud || !ck || !secret) { console.log("[distribute] no image: Pixabay or Cloudinary keys missing"); return null; }
  try {
    const search = async (q) => (await (await xfetch(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q.slice(0, 100))}&image_type=photo&orientation=horizontal&safesearch=true&per_page=20`, {}, { timeout: 20000, label: "Pixabay search" })).json()).hits || [];
    let hits = await search(query);
    if (!hits.length) hits = await search("small business office");
    const p = hits[Math.floor(Math.random() * hits.length)];
    if (!p) return null;
    const file = await xfetch(p.largeImageURL, {}, { timeout: 30000, label: "Pixabay download" });
    if (!file.ok) throw new Error(`Pixabay download ${file.status}`);
    const params = { folder: "distribution", public_id: `pixabay-${p.id}`, timestamp: String(Math.floor(Date.now() / 1000)) };
    const fd = new FormData();
    fd.append("file", await file.blob(), "cover.jpg");
    for (const [k, v] of Object.entries({ ...params, api_key: ck, signature: cloudinarySignature(params, secret) })) fd.append(k, v);
    const j = await (await xfetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: fd }, { timeout: 60000, label: "Cloudinary upload" })).json();
    if (!j.secure_url) throw new Error(j.error?.message || "Cloudinary upload failed");
    return { url: j.secure_url, publicId: j.public_id, credit: `Image by ${p.user} from Pixabay` };
  } catch (e) { console.log(`[distribute] no image: ${e.message}`); return null; }
}

const body = (brand, d, image) => `${d.content.trim()}\n\n---\n\n[${BRANDS[brand].cta}](${BRANDS[brand].link})\n\n*${image ? `${image.credit}. ` : ""}This article was drafted with AI assistance.*`;
const devTags = (tags) => [...new Set((tags || []).map((t) => String(t).toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean))].slice(0, 4);

async function post(url, headers, body, label) {
  const r = await xfetch(url, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "user-agent": "zeecomedia-distribute", ...headers }, body: body && JSON.stringify(body) }, { label });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${label} (${r.status}): ${JSON.stringify(j).slice(0, 200)}`);
  return j;
}
const publishers = {
  devto: { key: "DEVTO_API_KEY", async send(a, env) {
    const j = await post("https://dev.to/api/articles", { "api-key": env.DEVTO_API_KEY, accept: "application/vnd.forem.api-v1+json" }, { article: { title: a.title, body_markdown: a.content, published: true, tags: devTags(a.tags), ...(a.image ? { main_image: a.image.url } : {}) } }, "dev.to");
    return j.url;
  } },
  medium: { key: "MEDIUM_TOKEN", async send(a, env) {
    const h = { authorization: `Bearer ${env.MEDIUM_TOKEN}` };
    const me = await post("https://api.medium.com/v1/me", h, null, "Medium sign-in");
    const content = `# ${a.title}\n\n${a.image ? `![${a.title}](${a.image.url})\n\n` : ""}${a.content}`;
    const j = await post(`https://api.medium.com/v1/users/${me.data.id}/posts`, h, { title: a.title, contentFormat: "markdown", content, publishStatus: "public", tags: (a.tags || []).slice(0, 5) }, "Medium");
    return j.data.url;
  } },
};

/** Deletes covers a day after publishing, once Medium has had time to copy them. Covers dev.to links to are kept
 *  unless DISTRIBUTE_DELETE_IMAGES=all. A failed delete is tried again on the next run. */
export async function cleanupImages(state, env, { destroy = destroyAsset, now = Date.now() } = {}) {
  const keep = [];
  for (const i of state.images || []) {
    const due = now - i.at > 20 * 3600000 && (!i.devto || env.DISTRIBUTE_DELETE_IMAGES === "all");
    if (!due) { keep.push(i); continue; }
    await destroy(i.publicId, "image", { env }).catch((e) => { console.log(`[distribute] image delete failed: ${e.message}`); keep.push(i); });
  }
  state.images = keep;
}

export async function distribute({ store, env = process.env, dry = false, writer = write, trend = pickTrend, image = findImage } = {}) {
  const state = { used: [], titles: [], log: [], count: 0, ...(await store.getMeta("distribution")) };
  const targets = Object.entries(publishers).filter(([, p]) => env[p.key]);
  if (!dry && !targets.length) throw new Error("Set DEVTO_API_KEY and/or MEDIUM_TOKEN.");
  if (!dry) { await cleanupImages(state, env); await store.putMeta("distribution", state); }
  const brand = state.count % 2 === 0 ? "kl" : "zc"; // alternate the two brands
  const t = await trend(brand, state.used);
  const d = await writer({ brand, ...t, titles: state.titles });
  const photo = await image(d.imageSearch || t.query, env);
  const article = { title: d.title, tags: d.tags, image: photo, content: body(brand, d, photo) };
  if (dry) { await store.putMeta("distribution-preview", { ...article, trend: t.query, at: new Date().toISOString() }); return { dry: true, title: d.title }; }
  // Claim first, so a failure can never publish the same article twice.
  state.used = [...state.used, t.query.toLowerCase()].slice(-500);
  state.titles = [...state.titles, d.title].slice(-200);
  state.count += 1;
  await store.putMeta("distribution", state);
  const results = {};
  for (const [name, p] of targets) results[name] = await p.send(article, env).catch((e) => `FAILED: ${e.message}`);
  if (photo?.publicId) state.images = [...(state.images || []), { publicId: photo.publicId, at: Date.now(), devto: String(results.devto || "").startsWith("FAILED") ? false : !!results.devto }];
  state.log = [{ at: new Date().toISOString(), title: d.title, trend: t.query, results }, ...state.log].slice(0, 60);
  await store.putMeta("distribution", state);
  return { title: d.title, results };
}
