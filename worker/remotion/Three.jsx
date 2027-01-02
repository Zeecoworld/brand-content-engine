// 3D look: floating invoice cards (KleanLedger) or an opening laptop (Zeecomedia), text on top.
import React, { useMemo } from "react";
import { CanvasTexture, SRGBColorSpace } from "three";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { headFont, fit } from "./ui.jsx";

const Box = ({ size, color, ...p }) => (
  <mesh {...p}><boxGeometry args={size} /><meshStandardMaterial color={color} roughness={0.45} /></mesh>
);

// A small web page drawn on the laptop screen, using the scene's own words.
function pageTexture(brand, scene) {
  const c = document.createElement("canvas"); c.width = 990; c.height = 600;
  const g = c.getContext("2d"), t = brand.theme;
  const box = (color, ...r) => { g.fillStyle = color; g.fillRect(...r); };
  box("#ffffff", 0, 0, 990, 600); box(t.dark, 0, 0, 990, 80);
  g.fillStyle = "#ffffff"; g.font = "800 34px Inter, sans-serif"; g.fillText(brand.name, 40, 52);
  g.fillStyle = "#111111"; g.font = "800 62px Inter, sans-serif";
  let line = "", y = 190;
  for (const w of String(scene.sub || scene.headline).split(" ")) {
    if (line && g.measureText(line + " " + w).width > 900) { g.fillText(line, 45, y); line = w; y += 76; } else line = line ? line + " " + w : w;
  }
  g.fillText(line, 45, y);
  box(t.accent, 45, y + 40, 300, 84); g.fillStyle = t.dark; g.font = "800 32px Inter, sans-serif"; g.fillText("Get started", 100, y + 93);
  [0, 1, 2].forEach((i) => box("#e8eaef", 45 + i * 310, 470, 280, 100));
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function ThreeScene({ brand, scene, index }) {
  const f = useCurrentFrame(), { width, height } = useVideoConfig(), t = brand.theme;
  const page = useMemo(() => pageTexture(brand, scene), [brand.id, scene.headline, scene.sub]);
  const open = interpolate(f, [0, 30], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ background: t.gradient }}>
      <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 9], fov: 45 }}>
        <ambientLight intensity={1.2} />
        <directionalLight position={[3, 5, 6]} intensity={2} />
        {brand.id === "kleanledger" ? [0, 1, 2, 3, 4].map((i) => (
          <group key={i} position={[(i - 2) * 0.75, -1.3 + Math.sin(f / 18 + i) * 0.25 - (1 - open) * 4, -Math.abs(i - 2) * 0.8]} rotation={[-0.15, Math.sin(f / 40 + i) * 0.4, (i - 2) * -0.09]}>
            <Box size={[1.7, 2.3, 0.07]} color="#ffffff" />
            <Box size={[1.2, 0.22, 0.02]} color={t.accent} position={[0, 0.75, 0.05]} />
            {[0.25, -0.05, -0.35].map((y) => <Box key={y} size={[1.2, 0.08, 0.02]} color="#9aa5a3" position={[0, y, 0.05]} />)}
          </group>
        )) : (
          <group position={[0, -1.5, 0]} rotation={[0.25, -0.5 + f / 150 + index * 0.25, 0]}>
            <Box size={[3.6, 0.16, 2.4]} color="#b8bec9" />
            <group position={[0, 0.08, -1.2]} rotation={[1.45 - 1.7 * open, 0, 0]}>
              <Box size={[3.6, 2.3, 0.1]} color="#2b303b" position={[0, 1.15, 0]} />
              <mesh position={[0, 1.15, 0.065]}><planeGeometry args={[3.3, 2.0]} /><meshBasicMaterial map={page} toneMapped={false} /></mesh>
            </group>
          </group>
        )}
      </ThreeCanvas>
      <div style={{ position: "absolute", left: 50, right: 50, top: 160, textAlign: "center", fontFamily: headFont(t), fontWeight: 800, lineHeight: 1.08, color: t.ink, fontSize: fit(scene.headline, { max: 76, min: 48, short: 18, long: 60 }) }}>{scene.headline}</div>
      {scene.kind === "cta" && <div style={{ position: "absolute", left: 0, right: 0, bottom: 190, textAlign: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: 40, color: t.accent }}>{brand.site}</div>}
    </AbsoluteFill>
  );
}
