// assets.mjs, prepare the Remotion public dir: copy the @fontsource woff2
// files under the names fonts.js expects.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const FACES = [["inter", "@fontsource/inter", [400, 600, 800]], ["poppins", "@fontsource/poppins", [500, 600, 800]]];
export function prepareFonts(publicDir) {
  const out = path.join(publicDir, "fonts");
  fs.mkdirSync(out, { recursive: true });
  let n = 0;
  for (const [family, pkg, weights] of FACES) {
    const root = path.dirname(require.resolve(`${pkg}/package.json`));
    for (const w of weights) for (const subset of ["latin", "latin-ext"]) {
      const src = path.join(root, "files", `${family}-${subset}-${w}-normal.woff2`);
      if (!fs.existsSync(src)) throw new Error(`Missing font file ${src}; run npm install in worker/.`);
      fs.copyFileSync(src, path.join(out, `${family}-${subset}-${w}.woff2`)); n++;
    }
  }
  return n;
}
