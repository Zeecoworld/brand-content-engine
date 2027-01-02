// ui.jsx, brand primitives shared by image slides and the reel.
import React from "react";
import { Img, useCurrentFrame } from "remotion";
import { FONT_STACK } from "./fonts.js";

export const hexToRgb = (hex) => { const m = String(hex).replace("#", ""); const n = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
export const headFont = (theme) => (theme.font === "poppins" ? FONT_STACK.poppins : FONT_STACK.inter);
export const bodyFont = () => FONT_STACK.inter;

/** Font size that fits a text into its box: shrinks as the text gets longer. */
export function fit(text, { max, min, short = 18, long = 70 }) {
  const n = String(text || "").length;
  if (n <= short) return max;
  if (n >= long) return min;
  return Math.round(max - ((max - min) * (n - short)) / (long - short));
}

/** Headline with the final word (or two) painted in the accent colour. */
export function AccentText({ text, accent, accentWords = 1, style }) {
  const w = String(text || "").split(" ").filter(Boolean);
  if (w.length < 3) return <span style={style}>{text}</span>;
  const k = Math.min(accentWords, Math.max(1, Math.floor(w.length / 3)));
  return <span style={style}>{w.slice(0, -k).join(" ")} <span style={{ color: accent }}>{w.slice(-k).join(" ")}</span></span>;
}

export function BrandPill({ brand, scale = 1, onPhoto = true }) {
  const t = brand.theme;
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 14 * scale, background: rgba(t.dark, onPhoto ? 0.72 : 0.5), border: `${2 * scale}px solid ${rgba(t.accent, 0.55)}`, borderRadius: 999, padding: `${12 * scale}px ${26 * scale}px ${12 * scale}px ${18 * scale}px`, backdropFilter: "blur(6px)" }}>
      <span style={{ width: 22 * scale, height: 22 * scale, borderRadius: 999, background: t.accent, boxShadow: `0 0 ${18 * scale}px ${rgba(t.accent, 0.8)}` }} />
      <span style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: 28 * scale, letterSpacing: 3 * scale, color: t.ink, textTransform: "uppercase" }}>{brand.name}</span>
    </div>
  );
}

export function Arrow({ size = 44, color = "#fff", stroke = 6 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none"><path d="M8 24h30M26 11l13 13-13 13" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function Check({ size = 40, color = "#fff", stroke = 6 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none"><path d="M10 25l9 9 19-21" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function Cross({ size = 40, color = "#fff", stroke = 6 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none"><path d="M12 12l24 24M36 12L12 36" stroke={color} strokeWidth={stroke} strokeLinecap="round" /></svg>;
}

/** Photo (or branded pattern when there is none) with a readability overlay. */
export function Backdrop({ brand, photo, w, h, strength = "text", zoom = 1, shiftY = 0 }) {
  const t = brand.theme;
  const f = useCurrentFrame(); // shapes drift slowly in videos (frame 0 in stills)
  const overlay = strength === "cover"
    ? `linear-gradient(180deg, ${rgba(t.dark, 0.18)} 0%, ${rgba(t.dark, 0.5)} 38%, ${rgba(t.dark, 0.93)} 78%, ${rgba(t.dark, 0.98)} 100%)`
    : `linear-gradient(180deg, ${rgba(t.dark, 0.6)} 0%, ${rgba(t.dark, 0.84)} 55%, ${rgba(t.dark, 0.95)} 100%)`;
  return (
    <div style={{ position: "absolute", inset: 0, background: t.gradient, overflow: "hidden" }}>
      {photo ? (
        <Img src={photo} style={{ position: "absolute", left: 0, top: 0, width: w, height: h, objectFit: "cover", transform: `scale(${zoom}) translateY(${shiftY}px)`, transformOrigin: "50% 40%", filter: "saturate(1.08) contrast(1.04)" }} />
      ) : (
        <svg width={w} height={h} style={{ position: "absolute", inset: 0 }}>
          <defs><pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse"><path d="M 54 0 L 0 0 0 54" fill="none" stroke={rgba(t.ink, 0.045)} strokeWidth="2" /></pattern></defs>
          <rect width={w} height={h} fill="url(#grid)" />
          <circle cx={w * 0.92 + Math.sin(f / 38) * 26} cy={h * 0.12 + Math.cos(f / 44) * 22} r={w * 0.42} fill={rgba(t.accent, 0.13)} />
          <circle cx={w * 0.05 + Math.cos(f / 41) * 24} cy={h * 0.86 + Math.sin(f / 36) * 26} r={w * 0.36} fill={rgba(t.accent2 || t.accent, 0.1)} />
          <circle cx={w * 0.78 + Math.sin(f / 30) * 18} cy={h * 0.7 + Math.cos(f / 33) * 22} r={w * 0.18} fill="none" stroke={rgba(t.accent, 0.25)} strokeWidth="3" />
          <circle cx={w * 0.2 + Math.cos(f / 47) * 20} cy={h * 0.3 + Math.sin(f / 39) * 20} r={w * 0.07} fill={rgba(t.accent, 0.1)} />
        </svg>
      )}
      <div style={{ position: "absolute", inset: 0, background: overlay }} />
    </div>
  );
}
