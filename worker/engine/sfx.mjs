// Code-generated effects, one set per video style, timed to the scenes.
const RATE = 44100;
let seed = 1;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 1073741823.5) - 1;
const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);
const CUES = {
  whoosh: [0.35, (t) => noise() * Math.sin(Math.PI * t / 0.35) * 0.5],
  pop: [0.12, (t) => tone(420 + 2600 * t, t) * Math.exp(-30 * t)],
  stomp: [0.3, (t) => (tone(70, t) + noise() * 0.3 * Math.exp(-40 * t)) * Math.exp(-12 * t)],
  stamp: [0.18, (t) => (tone(140, t) + noise() * 0.6) * Math.exp(-28 * t)],
  tick: [0.05, (t) => tone(1800, t) * Math.exp(-90 * t)],
  chime: [0.7, (t) => (tone(880, t) + tone(1320, t)) * 0.5 * Math.exp(-6 * t)],
};
const BY_STYLE = { kinetic: "stomp", chat: "pop", receipt: "stamp", quiz: "chime", beforeafter: "whoosh", cashflow: "pop" };

export function synthSfx({ style, scenes, durationSec }) {
  const buf = new Float32Array(Math.ceil((durationSec + 1) * RATE));
  const add = (name, at) => {
    const [len, fn] = CUES[name], start = Math.round(at * RATE);
    for (let i = 0; i < len * RATE && start + i < buf.length; i++) buf[start + i] += fn(i / RATE) * 0.6;
  };
  scenes.forEach((s, i) => {
    add(s.kind === "cta" ? "chime" : BY_STYLE[style] || "whoosh", s.start + 0.02);
    if (style === "quiz" && s.kind === "hook") for (let k = 1; k < 5; k++) add("tick", s.start + (k * s.duration * 0.9) / 5);
    if (style === "kinetic") add("stomp", s.start + s.duration / 2);
    if (i && style !== "classic") add("whoosh", Math.max(0, s.start - 0.2));
  });
  return { samples: buf, sampleRate: RATE };
}
