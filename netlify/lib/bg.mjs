// bg.mjs, start a Netlify background function (they answer 202 at once and run up to 15 minutes).
export async function callBackground(name, body = {}, { env = process.env, fetchFn = fetch } = {}) {
  const base = env.URL || env.DEPLOY_URL;
  if (!base) throw new Error("Netlify URL is not available in this environment.");
  const r = await fetchFn(`${base}/.netlify/functions/${name}`, { method: "POST", headers: { "x-worker-secret": env.WORKER_SECRET || "", "content-type": "application/json" }, body: JSON.stringify(body) });
  if (![200, 202].includes(r.status)) throw new Error(`${name} answered ${r.status}`);
}
