// cloud.mjs, Cloudinary upload (worker) and delete (Netlify cleanup). Signed requests.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { xfetch } from "./llm.mjs";

const sig = (params, secret) => createHash("sha1").update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join("&") + secret).digest("hex");
const creds = (env) => {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = env;
  if (!cloud || !key || !secret) throw new Error("Cloudinary secrets are not set (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET).");
  return { cloud, key, secret };
};

/** Upload a file; `kind` is "image" or "video". Returns { publicId, url }.
 *  With LOCAL_UPLOAD_DIR set (dry runs, samples) files are copied there instead and a file:// URL is returned. */
export async function uploadFile(file, { folder, publicId, kind = "image", env = process.env, fetchImpl = xfetch }) {
  if (env.LOCAL_UPLOAD_DIR) {
    const dest = path.join(env.LOCAL_UPLOAD_DIR, folder, `${publicId}.${kind === "image" ? "jpg" : "mp4"}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(file, dest);
    return { publicId: `${folder}/${publicId}`, url: `file://${dest}` };
  }
  const { cloud, key, secret } = creds(env);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const params = { folder, invalidate: "true", public_id: publicId, timestamp };
  const fd = new FormData();
  fd.append("file", new Blob([fs.readFileSync(file)], { type: kind === "image" ? "image/jpeg" : "video/mp4" }), kind === "image" ? "image.jpg" : "video.mp4");
  for (const [k, v] of Object.entries({ ...params, api_key: key, signature: sig(params, secret) })) fd.append(k, v);
  const r = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloud}/${kind}/upload`, { method: "POST", body: fd }, { timeout: 300000, label: "Cloudinary upload" });
  const j = await r.json().catch(() => ({}));
  if (!j.secure_url) throw new Error("Cloudinary upload failed: " + (j.error?.message || r.status));
  return { publicId: j.public_id, url: j.secure_url };
}

/** Delete an asset by public id (used after posts are live, to stay within the free quota). */
export async function destroyAsset(publicId, kind = "image", { env = process.env, fetchImpl = xfetch } = {}) {
  const { cloud, key, secret } = creds(env);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const params = { invalidate: "true", public_id: publicId, timestamp };
  const body = new URLSearchParams({ ...params, api_key: key, signature: sig(params, secret) });
  const r = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloud}/${kind}/destroy`, { method: "POST", body }, { timeout: 30000, label: "Cloudinary delete" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !["ok", "not found"].includes(j.result)) throw new Error("Cloudinary delete failed: " + (j.error?.message || j.result || r.status));
  return j.result;
}
export const cloudinarySignature = sig;
