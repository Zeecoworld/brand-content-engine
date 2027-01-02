// Alternative reel looks (kinetic, chat, receipt, quiz) and post looks (meme, tweet, checklist).
import React from "react";
import { AbsoluteFill, interpolate, spring, useVideoConfig } from "remotion";
import { rgba, fit, headFont, bodyFont, Check, Cross } from "./ui.jsx";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const col = { display: "flex", flexDirection: "column", justifyContent: "center" };

// Motion and layouts adapted from doorlessai/explainer-video (MIT, see THIRD_PARTY_NOTICES.md).
export function StyledScene({ style, brand, scene, index, scenes, f, compare }) {
  const t = brand.theme, { fps, durationInFrames: D } = useVideoConfig(), head = headFont(t);
  const pop = (d = 0) => spring({ frame: f - d, fps, config: { damping: 16, stiffness: 240, mass: 0.8 } });
  const ramp = (a, b) => interpolate(f, [a, b], [0, 1], clamp);
  const text = scene.kind === "stat" && scene.stat ? `${scene.stat.value} ${scene.stat.label}` : scene.headline;
  const sub = scene.kind === "cta" ? brand.site : scene.items?.length ? scene.items.join(", ") : scene.sub;
  const soFar = scenes.slice(0, index + 1);
  const big = (max) => ({ fontFamily: head, fontWeight: 800, lineHeight: 1.05, fontSize: fit(text, { max, min: max * 0.6, short: 18, long: 60 }) });
  const oval = (color, d) => (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" style={{ position: "absolute", inset: "-14px -18px", width: "calc(100% + 36px)", height: "calc(100% + 28px)", overflow: "visible" }}>
      <path d="M50 2C85 1 99 10 98 21S78 39 47 38S1 31 2 19S24 3 62 4" fill="none" stroke={color} strokeWidth="5" vectorEffect="non-scaling-stroke" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - ramp(d, d + 22)} />
    </svg>
  );

  if (style === "kinetic") {
    // full-screen colour flips on each half beat, rotated slab, sunburst, shutter wipe
    const inks = [[t.accent, "#09090B"], ["#FFFFFF", "#09090B"], ["#09090B", t.accent], [t.dark, "#FFFFFF"]];
    const [bg, fg] = inks[(index * 2 + (f > D / 2 ? 1 : 0)) % 4];
    return (
      <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
        <AbsoluteFill style={{ inset: "-50%", opacity: 0.1, transform: `rotate(${f * 0.6}deg)`, background: `repeating-conic-gradient(${fg} 0 6deg, transparent 6deg 13deg)` }} />
        <AbsoluteFill style={{ ...col, padding: "140px 44px", transform: `scale(${1.08 - 0.08 * pop()})` }}>
          <div style={{ transform: "rotate(-1.3deg)" }}>
            {String(text).split(" ").map((w, i) => (
              <div key={i} style={{ ...big(120), fontSize: Math.min(big(120).fontSize, Math.floor(880 / Math.max(...String(text).split(" ").map((x) => x.length)))), textTransform: "uppercase", letterSpacing: -4, color: fg, transform: `scale(${2.2 - 1.2 * pop(i * 3)})`, opacity: ramp(i * 3, i * 3 + 3) }}>{w}</div>
            ))}
            <div style={{ height: 22, width: `${ramp(4, 18) * 100}%`, background: fg, marginTop: 20 }} />
          </div>
          {sub && <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 32, color: fg, marginTop: 30 }}>{sub}</div>}
        </AbsoluteFill>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${(1 - ramp(0, 6)) * 100}%`, background: "#09090B" }} />
      </AbsoluteFill>
    );
  }
  if (style === "chat") {
    // tilted hero post, then a chat thread with reactions and a marker circle
    const avatar = <div style={{ width: 82, height: 82, borderRadius: 99, background: t.accent }} />;
    return (
      <AbsoluteFill style={{ background: "#090D16", padding: "150px 36px 130px", ...col, perspective: 1400, fontFamily: bodyFont(), color: "#fff" }}>
        {index === 0 ? (
          <div style={{ background: "#151B28", borderRadius: 36, padding: 44, transform: `rotateX(9deg) rotateY(${-10 + 6 * ramp(0, D)}deg) scale(${0.85 + 0.15 * pop()})` }}>
            <div style={{ display: "flex", gap: 20, alignItems: "center", fontSize: 34, fontWeight: 800 }}>{avatar}{brand.name}<span style={{ color: "#1D9BF0" }}>✔</span></div>
            <div style={{ ...big(72), marginTop: 36 }}>{text}</div>
          </div>
        ) : (
          <div style={{ background: "#151B28", borderRadius: 36, padding: 30, display: "flex", flexDirection: "column", gap: 34, transform: `scale(${1 + 0.06 * ramp(0, D)})` }}>
            {soFar.slice(-4).map((s, i, a) => {
              const n = index - (a.length - 1 - i), mine = n % 2 === 1, last = i === a.length - 1, p = last ? pop(8) : 1;
              return (
                <div key={n} style={{ position: "relative", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: 510, background: mine ? "#1D9BF0" : "#2A3244", borderRadius: 30, padding: "22px 28px", fontSize: 36, fontWeight: 600, opacity: p, transform: `translateY(${(1 - p) * 60}px)` }}>
                  {s.headline}
                  {last && (s.kind === "cta" ? oval("#FACC15", 16) : <div style={{ position: "absolute", right: 10, bottom: -26, fontSize: 24, background: "#090D16", borderRadius: 99, padding: "4px 14px", transform: `scale(${pop(22)})` }}>🔥</div>)}
                </div>
              );
            })}
          </div>
        )}
      </AbsoluteFill>
    );
  }
  if (style === "receipt") {
    // roll feeds out of the machine, active line travels to the middle, red marker oval
    return (
      <AbsoluteFill style={{ background: "#211D22", overflow: "hidden", fontFamily: "monospace", color: "#211D22" }}>
        <div style={{ position: "absolute", left: 70, right: 70, bottom: 640 - (1 - pop()) * 150, background: "linear-gradient(90deg,#CDB698,#FFF2DB 8%,#F0DDBA 90%,#AE947F)", padding: "40px 44px 0" }}>
          <div style={{ textAlign: "center", fontSize: 36, fontWeight: 700, paddingBottom: 24, borderBottom: "4px dashed #75696C" }}>{brand.name.toUpperCase()}</div>
          {soFar.map((s, i) => (
            <div key={i} style={{ position: "relative", margin: "34px 0", fontSize: i === index ? 44 : 28, fontWeight: 700, opacity: i === index ? ramp(2, 10) : 0.5 }}>
              {s.headline}{i === index && oval("#BC2336", 14)}
            </div>
          ))}
        </div>
        <div style={{ position: "absolute", left: 30, right: 30, bottom: 550, height: 110, borderRadius: 30, background: "linear-gradient(#AD9C93,#EBD7CB 30%,#363137)" }} />
        {sub && <div style={{ position: "absolute", left: 60, right: 60, bottom: 420, fontSize: 34, color: "#FFF0CE", textAlign: "center" }}>{sub}</div>}
      </AbsoluteFill>
    );
  }
  if (style === "beforeafter" && compare && scene.kind !== "cta") {
    // wipe slider: busy grey "before" uncovered by the clean "after", then a return sweep
    const x = interpolate(f, [0, D * 0.2, D * 0.55, D * 0.7, D * 0.9], [100, 100, 12, 55, 0], clamp);
    const panel = (label, body, bg, ink, extra) => (
      <AbsoluteFill style={{ ...col, background: bg, color: ink, padding: 60, textAlign: "center", ...extra }}>
        <div style={{ fontFamily: "monospace", fontSize: 34, letterSpacing: 8 }}>{label}</div>
        <div style={{ fontFamily: head, fontWeight: 800, fontSize: 56, marginTop: 30 }}>{body}</div>
      </AbsoluteFill>
    );
    return (
      <AbsoluteFill style={{ background: "#101322" }}>
        <div style={{ position: "absolute", left: 50, right: 50, top: 150, ...big(56), color: "#F5F3FC" }}>{text}</div>
        <div style={{ position: "absolute", left: 50, width: 620, top: 420, height: 620, borderRadius: 34, overflow: "hidden" }}>
          {panel("AFTER", compare.good, "#BFD3FF", "#101322", { justifyContent: "flex-end" })}
          {panel("BEFORE", compare.bad, "#444661", "#F5F3FC", { clipPath: `inset(0 ${100 - x}% 0 0)`, justifyContent: "flex-start" })}
          <div style={{ position: "absolute", top: 0, bottom: 0, left: `${x}%`, width: 8, background: "#B7AAFF", boxShadow: "0 0 30px #B7AAFF" }} />
        </div>
      </AbsoluteFill>
    );
  }
  if (style === "cashflow" && compare && scene.kind !== "cta") {
    // split screen: coins leak away on one route and loop back on the other
    return (
      <AbsoluteFill style={{ background: "#0D1526" }}>
        <div style={{ position: "absolute", left: 40, right: 40, top: 150, textAlign: "center", color: "#FFD51B", textTransform: "uppercase", ...big(58) }}>{text}</div>
        {[[compare.bad, "#FF5156", false], [compare.good, t.accent, true]].map(([label, c, loop], k) => (
          <div key={k} style={{ position: "absolute", left: k * 360, width: 360, top: 450, bottom: 100, borderLeft: k ? "5px solid #FFF0CE" : 0 }}>
            {Array.from({ length: 6 }, (_, i) => {
              const p = (f / 60 + i / 6) % 1, a = p * Math.PI * 2;
              return <div key={i} style={{ position: "absolute", width: 56, height: 56, borderRadius: 99, background: "#FFD51B", border: `8px solid ${c}`, left: 150 + (loop ? Math.sin(a) * 110 : p * 120 - 60), top: loop ? 190 - Math.cos(a) * 150 : p * 400, opacity: loop ? 1 : 1 - p }} />;
            })}
            <div style={{ position: "absolute", left: 24, right: 24, bottom: 130, textAlign: "center", color: c, fontFamily: head, fontWeight: 800, fontSize: 38, transform: `scale(${pop(k * 10)})` }}>{label}</div>
          </div>
        ))}
      </AbsoluteFill>
    );
  }
  // quiz: timing dial sweeps, paper card, seal breaks open green
  const asking = scene.kind === "hook", left = Math.max(0, 1 - f / (D * 0.9));
  return (
    <AbsoluteFill style={{ ...col, alignItems: "center", textAlign: "center", background: t.bg2 || t.bg, padding: "140px 52px", gap: 50 }}>
      <div style={{ width: 250, height: 250, borderRadius: 999, background: `conic-gradient(${asking ? "#FFBC38" : t.accent} ${asking ? left * 360 : 360}deg, #3a4663 0)`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 200, height: 200, borderRadius: 999, background: t.bg, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: head, fontWeight: 800, fontSize: 90, transform: `scale(${pop()})` }}>{asking ? Math.ceil(left * 5) : scene.kind === "cta" ? "→" : "✓"}</div>
      </div>
      <div style={{ position: "relative", width: "100%", background: "#FBF9F5", color: "#14161C", borderRadius: 30, padding: "56px 36px", ...big(64) }}>
        {text}
        {!asking && <div style={{ position: "absolute", inset: 0, borderRadius: 30, background: "#FFBC38", clipPath: `inset(0 0 0 ${ramp(8, 24) * 100}%)` }} />}
      </div>
      {sub && <div style={{ fontFamily: bodyFont(), fontSize: 34, color: "#fff" }}>{sub}</div>}
    </AbsoluteFill>
  );
}

const strip = (s) => String(s || "").replace(/^\s*(myth|fact)\s*:\s*/i, "");

export function StyledPost({ brand, slide }) {
  const t = brand.theme, head = headFont(t);
  if (slide.variant === "meme") {
    const rows = [[false, slide.meme.no], [true, slide.meme.yes]];
    return (
      <AbsoluteFill style={{ background: "#fff" }}>
        {rows.map(([ok, txt]) => (
          <div key={String(ok)} style={{ flex: 1, display: "flex", borderBottom: "6px solid #111" }}>
            <div style={{ width: 380, background: ok ? t.accent : "#ff6b6b", ...col, alignItems: "center", gap: 30 }}>
              {ok ? <Check size={200} color="#111" /> : <Cross size={200} color="#111" />}
              <div style={{ fontFamily: head, fontWeight: 800, fontSize: 56, color: "#111" }}>{ok ? "YES" : "NAH"}</div>
            </div>
            <div style={{ flex: 1, ...col, padding: 56, fontFamily: head, fontWeight: 800, color: "#111", fontSize: fit(txt, { max: 72, min: 46, short: 25, long: 80 }), lineHeight: 1.15 }}>{strip(txt)}</div>
          </div>
        ))}
        <div style={{ position: "absolute", right: 24, bottom: 20, fontFamily: bodyFont(), fontSize: 28, color: "#555" }}>{brand.site}</div>
      </AbsoluteFill>
    );
  }
  if (slide.variant === "tweet") {
    return (
      <AbsoluteFill style={{ background: t.gradient, ...col, padding: 70 }}>
        <div style={{ background: "#fff", borderRadius: 44, padding: 64, color: "#0f1419" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <div style={{ width: 100, height: 100, borderRadius: 999, background: t.accent, color: t.dark, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: head, fontWeight: 800, fontSize: 52 }}>{brand.name[0]}</div>
            <div style={{ fontFamily: bodyFont() }}><div style={{ fontWeight: 800, fontSize: 40 }}>{brand.name}</div><div style={{ fontSize: 32, color: "#667" }}>@{brand.handle}</div></div>
          </div>
          <div style={{ fontFamily: bodyFont(), fontWeight: 600, fontSize: fit(slide.headline, { max: 68, min: 52, short: 30, long: 72 }), lineHeight: 1.25, marginTop: 44 }}>{slide.headline}</div>
          {slide.body && <div style={{ fontFamily: bodyFont(), fontSize: 40, lineHeight: 1.35, marginTop: 30 }}>{slide.body}</div>}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: "#fdf6d8", padding: "110px 80px", fontFamily: bodyFont(), color: "#222" }}>
      <div style={{ fontFamily: head, fontWeight: 800, fontSize: 70, lineHeight: 1.1, marginBottom: 40 }}>{slide.headline}</div>
      {slide.items.map((it, i) => (
        <div key={i} style={{ display: "flex", gap: 28, alignItems: "center", padding: "30px 0", borderBottom: "3px solid #d9cf9f", fontSize: 40, fontWeight: 600 }}>
          <div style={{ flex: "0 0 60px", height: 60, border: "5px solid #222", borderRadius: 12 }}><Check size={50} color={t.bg} /></div>{it}
        </div>
      ))}
      <div style={{ position: "absolute", left: 80, bottom: 60, fontSize: 34 }}>Save this • {brand.site}</div>
    </AbsoluteFill>
  );
}
