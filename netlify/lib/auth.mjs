// auth.mjs, the Ideas/Queue UI is protected by ADMIN_PASSWORD (sent as the
// x-admin-password header); the render worker and background functions use
// WORKER_SECRET (x-worker-secret). If ADMIN_PASSWORD is not set the UI is
// open: fine for a first look, set it before going live.
import { timingSafeEqual } from "node:crypto";
const eq = (a, b) => { const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? "")); return x.length === y.length && timingSafeEqual(x, y); };
export function adminOk(req, env = process.env) {
  if (!env.ADMIN_PASSWORD) return true;
  return eq(req.headers.get("x-admin-password"), env.ADMIN_PASSWORD);
}
export function workerOk(req, env = process.env) {
  return !!env.WORKER_SECRET && eq(req.headers.get("x-worker-secret"), env.WORKER_SECRET);
}
export const forbidden = () => new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { "content-type": "application/json" } });
export const json = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
