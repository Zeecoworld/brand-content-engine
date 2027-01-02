// reel.mjs, timeline for a reel: each scene lasts as long as its narration
// (plus a beat), with sensible minimums, and the voice starts just after the scene does.
export const SCENE_MIN = { hook: 2.8, point: 2.6, steps: 4.2, stat: 3.0, cta: 3.2 };
export function layoutScenes(scenes, voiceDurs = [], { pad = 0.5, maxTotal = 48 } = {}) {
  let laid = scenes.map((s, i) => ({ ...s, duration: Math.max(SCENE_MIN[s.kind] || 2.6, (voiceDurs[i] || 0) + pad), voiceDuration: voiceDurs[i] || 0 }));
  const total = laid.reduce((a, s) => a + s.duration, 0);
  if (total > maxTotal) { const k = maxTotal / total; laid = laid.map((s) => ({ ...s, duration: Math.max(2.2, s.duration * k) })); }
  let t = 0;
  laid = laid.map((s) => { const out = { ...s, start: t, voiceStart: t + 0.12 }; t += s.duration; return out; });
  return { scenes: laid, durationSec: t };
}
