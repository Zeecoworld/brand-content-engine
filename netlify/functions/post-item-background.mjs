import { stores } from "../lib/store.mjs";
import { postItem } from "../lib/poster.mjs";
import { workerOk } from "../lib/auth.mjs";

// Background (15 min): publish one claimed item to its brand's Facebook Page
// and Instagram. Only platforms not yet posted are attempted.
export default async (req) => {
  if (!workerOk(req)) return;
  const { id, only = null } = await req.json().catch(() => ({}));
  const store = stores();
  const item = id && (await store.getItem(id));
  if (!item || !["posting", "ready"].includes(item.status)) return;
  try {
    const r = await postItem(item, { only });
    await store.updateItem(id, () => ({ platforms: r.platforms, status: r.status, error: r.error, postedAt: r.status === "posted" ? new Date().toISOString() : undefined }));
    console.log(`[post] ${id}: ${r.status}${r.error ? ` (${r.error})` : ""}`);
  } catch (e) {
    console.error(`[post] ${id} crashed:`, e?.stack || e);
    await store.updateItem(id, () => ({ status: "failed", error: String(e.message).slice(0, 300) }));
  }
};
