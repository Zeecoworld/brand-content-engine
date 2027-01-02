// fonts.js, loads Inter + Poppins (latin AND latin-ext, so the naira sign ₦
// renders) from files the worker copies into <public>/fonts, and holds the
// render until they are ready. Safe to call from every composition.
import { staticFile, delayRender, continueRender } from "remotion";

const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
export const FONT_FILES = [
  ["Inter", [400, 600, 800]], ["Poppins", [500, 600, 800]],
].flatMap(([family, weights]) => weights.flatMap((w) => [["latin", LATIN], ["latin-ext", EXT]].map(([subset, range]) => ({ family, weight: w, subset, range, file: `fonts/${family.toLowerCase()}-${subset}-${w}.woff2` }))));

export const FONT_STACK = {
  inter: '"Inter", "DejaVu Sans", "Liberation Sans", Arial, sans-serif',
  poppins: '"Poppins", "Inter", "DejaVu Sans", "Liberation Sans", Arial, sans-serif',
};

let started = false;
export function ensureFonts() {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("loading brand fonts", { timeoutInMilliseconds: 45000 });
  const css = FONT_FILES.map((f) => `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:normal;font-display:block;src:url("${staticFile(f.file)}") format("woff2");unicode-range:${f.range};}`).join("\n");
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
  const loads = [];
  for (const [family, weights] of [["Inter", [400, 600, 800]], ["Poppins", [500, 600, 800]]]) for (const w of weights) loads.push(document.fonts.load(`${w} 40px "${family}"`, "Aa₦0"));
  Promise.all(loads).catch(() => {}).then(() => continueRender(handle));
}
