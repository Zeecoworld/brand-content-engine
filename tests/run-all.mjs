// Runs every tests/*-test.mjs in its own process; exits non-zero if any fails.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const dir = path.dirname(fileURLToPath(import.meta.url));
let failed = 0;
for (const f of readdirSync(dir).filter((f) => f.endsWith("-test.mjs")).sort()) {
  const r = spawnSync(process.execPath, [path.join(dir, f)], { encoding: "utf8" });
  const last = r.stdout.trim().split("\n").filter(Boolean).pop() || "";
  if (r.status === 0) console.log(`PASS ${f.padEnd(24)} ${last}`);
  else { failed++; console.log(`FAIL ${f}\n${r.stdout}\n${r.stderr}`); }
}
console.log(failed ? `\n${failed} suite(s) failed` : "\nall suites passed");
process.exit(failed ? 1 : 0);
