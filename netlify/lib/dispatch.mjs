// dispatch.mjs, ask GitHub Actions to render items (repository_dispatch).
// Auth: GitHub App installation token (github-auth.mjs) or GITHUB_TOKEN.
import { getGithubToken, clearTokenCache, appConfigured } from "./github-auth.mjs";
import { brandById, brandSettings } from "./brands.mjs";

import { stores } from "./store.mjs";
import { weightsFrom } from "./analytics.mjs";

const CHUNK = 6; // client_payload is limited to ~64 KB; 6 items is far below it
export async function dispatchRender(items, { fetchFn = fetch, env = process.env } = {}) {
  if (!env.GITHUB_REPO) throw new Error("GITHUB_REPO is not set in Netlify.");
  const weights = {};
  for (const id of new Set(items.map((i) => i.brand))) {
    try { weights[id] = weightsFrom(await stores().getMeta(`analytics/${id}`)); } catch { /* no analytics yet */ }
  }
  const payloadItem = (it) => {
    const b = brandById(it.brand), s = brandSettings(b, env);
    return { id: it.id, brand: it.brand, format: it.format, idea: it.idea, weights: weights[it.brand]?.styles || null, theme: s.theme, link: s.link };
  };
  const send = (token, batch) => fetchFn(`https://api.github.com/repos/${env.GITHUB_REPO}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "brand-content-engine" },
    body: JSON.stringify({ event_type: "render-content", client_payload: { payload: JSON.stringify({ items: batch.map(payloadItem) }) } }),
  });
  for (let k = 0; k < items.length; k += CHUNK) {
    const batch = items.slice(k, k + CHUNK);
    let r = await send(await getGithubToken({ env, fetchFn }), batch);
    if (r.status === 401 && appConfigured(env)) { clearTokenCache(); r = await send(await getGithubToken({ env, fetchFn }), batch); }
    if (r.status !== 204) throw new Error(`GitHub answered ${r.status}: ${(await r.text()).slice(0, 200)}${r.status === 403 || r.status === 404 ? " (the app/token needs Contents: write on this repo)" : ""}`);
  }
}
