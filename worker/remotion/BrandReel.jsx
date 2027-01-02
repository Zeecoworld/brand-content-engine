// BrandReel.jsx, 720x1280 vertical video: one scene per narrated beat,
// Ken-Burns photo backgrounds (or branded patterns), animated headlines,
// stat count-ups, staggered steps, story-style progress bar, brand pill and
// call to action. Voiceover and music are single WAV tracks mixed by Remotion.
import React, { useMemo } from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ensureFonts } from "./fonts.js";
import { Backdrop, BrandPill, fit, rgba, headFont, bodyFont } from "./ui.jsx";
import { StyledScene } from "./styles.jsx";
import { ThreeScene } from "./Three.jsx";
import { Captions } from "./Captions.jsx";

export const RW = 720, RH = 1280, FPS = 30;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function Words({ text, frame, delay = 0, style, accent, accentLast = true }) {
  const { fps } = useVideoConfig();
  const words = String(text || "").split(" ").filter(Boolean);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: style?.textAlign === "center" ? "center" : "flex-start", columnGap: "0.28em", rowGap: "0.04em", ...style }}>
      {words.map((w, i) => {
        const s = spring({ frame: frame - delay - i * 3, fps, config: { damping: 14, stiffness: 150, mass: 0.7 } });
        const isAccent = accent && accentLast && words.length >= 3 && i >= words.length - 1;
        return <span key={i} style={{ display: "inline-block", opacity: clamp(s * 1.4, 0, 1), transform: `translateY(${(1 - s) * 38}px) scale(${0.92 + 0.08 * s})`, color: isAccent ? accent : undefined }}>{w}</span>;
      })}
    </div>
  );
}

function ProgressBar({ brand, scenes, frame }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: 36, right: 36, top: 26, display: "flex", gap: 8 }}>
      {scenes.map((s, i) => {
        const a = s.start * FPS, b = (s.start + s.duration) * FPS;
        const p = clamp((frame - a) / (b - a), 0, 1);
        return <div key={i} style={{ flex: 1, height: 7, borderRadius: 4, background: rgba(t.ink, 0.28), overflow: "hidden" }}><div style={{ width: `${p * 100}%`, height: "100%", background: t.accent }} /></div>;
      })}
    </div>
  );
}

function countUp(value, f, dur = 36) {
  const m = String(value).match(/^([^0-9]*)([0-9][0-9,.]*)(.*)$/);
  if (!m) return value;
  const target = parseFloat(m[2].replace(/,/g, ""));
  if (!Number.isFinite(target)) return value;
  const dec = (m[2].split(".")[1] || "").length;
  const cur = interpolate(f, [0, dur], [0, target], { extrapolateRight: "clamp" });
  const txt = dec ? cur.toFixed(dec) : Math.round(cur).toLocaleString("en-US");
  return `${m[1]}${txt}${m[3]}`;
}

function SceneBody({ brand, scene, f, n, total }) {
  const t = brand.theme, { fps } = useVideoConfig();
  const pop = spring({ frame: f - 2, fps, config: { damping: 12, stiffness: 160 } });
  const common = { position: "absolute", left: 52, right: 52 };
  if (scene.kind === "hook") {
    return (
      <div style={{ ...common, top: 0, bottom: 150, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ width: `${clamp(f / 14, 0, 1) * 150}px`, height: 12, background: t.accent, borderRadius: 6, marginBottom: 34 }} />
        <Words text={scene.headline} frame={f} accent={t.accent} style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: fit(scene.headline, { max: 92, min: 56, short: 20, long: 62 }), lineHeight: 1.04, color: t.ink, textShadow: `0 4px 30px ${rgba(t.dark, 0.7)}` }} />
        {scene.sub && <div style={{ fontFamily: bodyFont(), fontSize: 36, color: rgba(t.ink, 0.9), marginTop: 30, opacity: clamp((f - 14) / 10, 0, 1) }}>{scene.sub}</div>}
      </div>
    );
  }
  if (scene.kind === "stat") {
    const v = scene.stat?.value || scene.headline;
    return (
      <div style={{ ...common, top: 0, bottom: 150, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontFamily: headFont(t), fontWeight: 800, color: t.accent, lineHeight: 1, fontSize: fit(v, { max: 190, min: 96, short: 4, long: 12 }), transform: `scale(${0.85 + 0.15 * pop})`, transformOrigin: "left center" }}>{countUp(v, f)}</div>
        <Words text={scene.stat?.label || scene.headline} frame={f} delay={10} style={{ fontFamily: bodyFont(), fontWeight: 600, fontSize: 48, lineHeight: 1.15, color: t.ink, marginTop: 16 }} />
      </div>
    );
  }
  if (scene.kind === "steps" && scene.items.length) {
    return (
      <div style={{ ...common, top: 150, bottom: 150, display: "flex", flexDirection: "column", justifyContent: "center", gap: 18 }}>
        <Words text={scene.headline} frame={f} accent={t.accent} style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: fit(scene.headline, { max: 60, min: 42, short: 22, long: 60 }), lineHeight: 1.06, color: t.ink, marginBottom: 10 }} />
        {scene.items.slice(0, 4).map((it, i) => {
          const s = spring({ frame: f - 14 - i * 12, fps, config: { damping: 15, stiffness: 140 } });
          return (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, background: rgba(t.dark, 0.66), border: `2px solid ${rgba(t.accent, 0.35)}`, borderRadius: 24, padding: "20px 26px", opacity: clamp(s * 1.5, 0, 1), transform: `translateX(${(1 - s) * 80}px)` }}>
              <div style={{ flex: "0 0 52px", height: 52, borderRadius: 99, background: t.accent, color: t.dark, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: 30 }}>{i + 1}</div>
              <div style={{ fontFamily: bodyFont(), fontWeight: 600, fontSize: 32, color: t.ink, lineHeight: 1.18 }}>{it}</div>
            </div>
          );
        })}
      </div>
    );
  }
  if (scene.kind === "cta") {
    return (
      <div style={{ ...common, top: 0, bottom: 120, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center" }}>
        <Words text={scene.headline} frame={f} accent={t.accent} style={{ textAlign: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: fit(scene.headline, { max: 78, min: 50, short: 20, long: 56 }), lineHeight: 1.06, color: t.ink }} />
        <div style={{ marginTop: 46, background: t.accent, color: t.dark, borderRadius: 999, padding: "24px 56px", fontFamily: headFont(t), fontWeight: 800, fontSize: 42, transform: `scale(${1 + 0.035 * Math.sin(f / 6)})`, boxShadow: `0 12px 50px ${rgba(t.accent, 0.45)}`, opacity: clamp((f - 10) / 8, 0, 1) }}>{brand.site}</div>
        <div style={{ marginTop: 34, fontFamily: bodyFont(), fontWeight: 600, fontSize: 28, letterSpacing: 4, color: rgba(t.ink, 0.78), opacity: clamp((f - 20) / 10, 0, 1) }}>FOLLOW @{String(brand.handle).toUpperCase()}</div>
      </div>
    );
  }
  // point
  return (
    <div style={{ ...common, top: 0, bottom: 150, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      {scene.num ? <div style={{ width: 104, height: 104, borderRadius: 99, background: t.accent, color: t.dark, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: 62, marginBottom: 34, transform: `scale(${pop})`, boxShadow: `0 10px 40px ${rgba(t.accent, 0.5)}` }}>{scene.num}</div>
        : <div style={{ width: `${clamp(f / 12, 0, 1) * 110}px`, height: 10, background: t.accent, borderRadius: 6, marginBottom: 30 }} />}
      <Words text={scene.headline} frame={f} accent={t.accent} style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: fit(scene.headline, { max: 70, min: 46, short: 24, long: 62 }), lineHeight: 1.08, color: t.ink, textShadow: `0 4px 26px ${rgba(t.dark, 0.6)}` }} />
      {scene.sub && <div style={{ fontFamily: bodyFont(), fontSize: 34, lineHeight: 1.3, color: rgba(t.ink, 0.88), marginTop: 26, opacity: clamp((f - 16) / 10, 0, 1) }}>{scene.sub}</div>}
    </div>
  );
}

function Scene({ brand, scene, index, total, style, scenes, compare }) {
  const f = useCurrentFrame(), { durationInFrames } = useVideoConfig();
  const p = f / durationInFrames;
  const fade = Math.min(clamp(f / 6, 0, 1), clamp((durationInFrames - f) / 5, 0, 1));
  if (style === "three") return <ThreeScene brand={brand} scene={scene} index={index} />;
  if (style !== "classic") return <StyledScene style={style} brand={brand} scene={scene} index={index} scenes={scenes} compare={compare} f={f} />;
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Backdrop brand={brand} photo={scene.photo} w={RW} h={RH} strength="text" zoom={1.04 + 0.11 * p} shiftY={-20 * p} />
      <SceneBody brand={brand} scene={scene} f={f} n={index} total={total} />
    </AbsoluteFill>
  );
}

export function BrandReel({ brand, scenes, audio = null, music = null, hasVoice = false, style = "classic", compare = null, sfx = null, captions = false }) {
  useMemo(() => ensureFonts(), []);
  const frame = useCurrentFrame(), { durationInFrames } = useVideoConfig();
  const t = brand.theme;
  let pointNum = 0;
  const numbered = scenes.map((s) => (s.kind === "point" ? { ...s, num: ++pointNum } : s));
  return (
    <AbsoluteFill style={{ background: t.bg, overflow: "hidden" }}>
      {numbered.map((s, i) => (
        <Sequence key={i} from={Math.round(s.start * FPS)} durationInFrames={Math.max(1, Math.round(s.duration * FPS))}>
          <Scene brand={brand} scene={s} index={i} total={scenes.length} style={style} scenes={numbered} compare={compare} />
        </Sequence>
      ))}
      <ProgressBar brand={brand} scenes={scenes} frame={frame} />
      <div style={{ position: "absolute", left: 36, top: 56 }}><BrandPill brand={brand} scale={0.62} /></div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 44, textAlign: "center", fontFamily: bodyFont(), fontWeight: 600, fontSize: 24, letterSpacing: 2, color: rgba(t.ink, 0.7) }}>{brand.site}</div>
      {captions && <Captions scenes={scenes} accent={t.accent} />}
      {sfx && <Audio src={staticFile(sfx)} volume={hasVoice ? 0.35 : 0.6} />}
      {hasVoice && audio && <Audio src={staticFile(audio)} />}
      {music && <Audio src={staticFile(music)} volume={(f) => interpolate(f, [0, 20, durationInFrames - 50, durationInFrames], [0, hasVoice ? 0.13 : 0.3, hasVoice ? 0.13 : 0.3, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })} />}
    </AbsoluteFill>
  );
}
