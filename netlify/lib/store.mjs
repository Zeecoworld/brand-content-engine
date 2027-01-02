// store.mjs, persistence on Netlify Blobs. One JSON document per content
// item (so the planner, the worker callback and the poster never overwrite
// each other's items), one per brand for ideas and runtime settings.
// Updates use ETag-conditional writes with retries where the Blobs client
// supports them. createStore() takes the blobs factory so tests run in memory.
import { getStore } from "@netlify/blobs";

const CHUNK = 20;
export function createStore(getStoreFn = getStore) {
  const items = () => getStoreFn({ name: "content-items", consistency: "strong" });
  const meta = () => getStoreFn({ name: "content-meta", consistency: "strong" });
  const key = (id) => `item/${id}`;

  async function listItems(filter = {}) {
    const s = items();
    const { blobs = [] } = await s.list({ prefix: "item/" });
    const out = [];
    for (let i = 0; i < blobs.length; i += CHUNK) {
      const batch = await Promise.all(blobs.slice(i, i + CHUNK).map((b) => s.get(b.key, { type: "json" }).catch(() => null)));
      out.push(...batch.filter(Boolean));
    }
    return out
      .filter((it) => (!filter.brand || it.brand === filter.brand) && (!filter.status || [].concat(filter.status).includes(it.status))
        && (!filter.fromIso || it.scheduledAt >= filter.fromIso) && (!filter.toIso || it.scheduledAt <= filter.toIso))
      .sort((a, b) => String(a.scheduledAt).localeCompare(String(b.scheduledAt)));
  }
  const getItem = (id) => items().get(key(id), { type: "json" });
  const putItem = (item) => items().setJSON(key(item.id), item);
  const deleteItem = (id) => items().delete(key(id));

  /** Read-modify-write one item. `fn(item)` returns a patch object, a full replacement, or null to abort. */
  async function updateItem(id, fn, { retries = 5 } = {}) {
    const s = items();
    for (let a = 0; a < retries; a++) {
      const got = typeof s.getWithMetadata === "function" ? await s.getWithMetadata(key(id), { type: "json" }) : { data: await s.get(key(id), { type: "json" }), etag: undefined };
      const cur = got?.data;
      if (!cur) return null;
      const res = await fn(cur);
      if (res === null || res === undefined) return cur;
      const next = { ...cur, ...res, updatedAt: new Date().toISOString() };
      const w = await s.setJSON(key(id), next, got.etag ? { onlyIfMatch: got.etag } : undefined);
      if (!w || w.modified !== false) return next; // modified:false = lost the race, retry
    }
    throw new Error(`Could not update item ${id}: too many concurrent writes`);
  }

  const getIdeas = (brand) => meta().get(`ideas/${brand}`, { type: "json" });
  const putIdeas = (brand, doc) => meta().setJSON(`ideas/${brand}`, doc);
  const getBrandSettings = async (brand) => (await meta().get(`settings/${brand}`, { type: "json" })) || {};
  const putBrandSettings = (brand, doc) => meta().setJSON(`settings/${brand}`, doc);
  const getMeta = (k) => meta().get(k, { type: "json" });
  const putMeta = (k, v) => meta().setJSON(k, v);

  return { listItems, getItem, putItem, deleteItem, updateItem, getIdeas, putIdeas, getBrandSettings, putBrandSettings, getMeta, putMeta };
}

/** In-memory Blobs stand-in (tests, local dry runs). Implements the calls createStore() uses. */
export function memoryBlobs() {
  const stores = new Map();
  let etagSeq = 0;
  return ({ name }) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async list({ prefix = "" } = {}) { return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((k) => ({ key: k, etag: m.get(k).etag })) }; },
      async get(k) { const e = m.get(k); return e ? JSON.parse(e.json) : null; },
      async getWithMetadata(k) { const e = m.get(k); return e ? { data: JSON.parse(e.json), etag: e.etag } : null; },
      async setJSON(k, v, opts = {}) {
        const cur = m.get(k);
        if (opts.onlyIfMatch && (!cur || cur.etag !== opts.onlyIfMatch)) return { modified: false };
        m.set(k, { json: JSON.stringify(v), etag: `e${++etagSeq}` });
        return { modified: true, etag: m.get(k).etag };
      },
      async delete(k) { m.delete(k); },
    };
  };
}

let singleton = null;
export const stores = () => (singleton ||= createStore());
/** Replace the shared store (local dev server and tests). */
export const useStore = (s) => { singleton = s; };
