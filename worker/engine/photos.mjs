// photos.mjs, stock photo backgrounds, the way the Pinterest app does it:
// search Pexels (then Pixabay) for the slide's keywords, pick one that has
// not been used yet, download it and embed it as a data URI. With no key (or
// no result) it returns null and the design falls back to its branded
// pattern, so a missing photo never blocks a post. Credits are returned so
// they can be kept with the item (Pexels asks for attribution).
import { xfetch } from "../../netlify/lib/llm.mjs";
import { seededRandom } from "../../netlify/lib/planner.mjs";

async function toDataUri(url, fetchImpl) {
  const r = await fetchImpl(url, {}, { timeout: 45000, label: "Photo download" });
  if (!r.ok) throw new Error(`photo download ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 5000 || buf.length > 6_000_000) throw new Error("photo size out of range");
  return `data:image/jpeg;base64,${buf.toString("base64")}`;
}

async function searchPexels(query, key, fetchImpl) {
  const r = await fetchImpl(`https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=20&size=large`, { headers: { Authorization: key } }, { timeout: 20000, label: "Pexels search" });
  if (!r.ok) throw new Error(`Pexels answered ${r.status}`);
  const j = await r.json();
  return (j.photos || []).filter((p) => p.src?.portrait || p.src?.large).map((p) => ({ id: `pexels:${p.id}`, url: p.src.portrait || p.src.large, credit: `Photo by ${p.photographer} on Pexels` }));
}
async function searchPixabay(query, key, fetchImpl) {
  const r = await fetchImpl(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=vertical&safesearch=true&per_page=20&min_height=1000`, {}, { timeout: 20000, label: "Pixabay search" });
  if (!r.ok) throw new Error(`Pixabay answered ${r.status}`);
  const j = await r.json();
  return (j.hits || []).filter((h) => h.largeImageURL).map((h) => ({ id: `pixabay:${h.id}`, url: h.largeImageURL, credit: `Image by ${h.user} from Pixabay` }));
}

/** Find one unused photo for `query`; tries `fallback` queries; returns {dataUri, credit, id} or null. */
export async function findPhoto(query, { seed = "x", used = new Set(), fallback = [], env = process.env, fetchImpl = xfetch } = {}) {
  const providers = [];
  if (env.PEXELS_API_KEY) providers.push((q) => searchPexels(q, env.PEXELS_API_KEY, fetchImpl));
  if (env.PIXABAY_API_KEY) providers.push((q) => searchPixabay(q, env.PIXABAY_API_KEY, fetchImpl));
  if (!providers.length) return null;
  const rnd = seededRandom(`${seed}:${query}`);
  for (const q of [query, ...fallback].filter(Boolean)) {
    for (const search of providers) {
      let results = [];
      try { results = await search(q); } catch (e) { console.warn(`Photo search "${q}": ${e.message}`); continue; }
      const fresh = results.filter((p) => !used.has(p.id));
      const pool = fresh.length ? fresh : [];
      while (pool.length) {
        const p = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
        try { const dataUri = await toDataUri(p.url, fetchImpl); used.add(p.id); return { dataUri, credit: p.credit, id: p.id, query: q }; }
        catch (e) { console.warn(`Photo ${p.id}: ${e.message}`); }
      }
    }
  }
  return null;
}
