import { stores } from "../lib/store.mjs";
import { workerOk } from "../lib/auth.mjs";
import { distribute } from "../lib/distribute.mjs";

export default async (req) => {
  if (!workerOk(req)) return;
  const body = await req.json().catch(() => ({}));
  const r = await distribute({ store: stores(), dry: !!body.dry }).catch((e) => ({ error: e.message }));
  console.log("[distribute]", JSON.stringify(r));
  if (r.error) await stores().putMeta("distribution-error", { at: new Date().toISOString(), error: r.error });
};
