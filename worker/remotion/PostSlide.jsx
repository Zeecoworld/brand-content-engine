// PostSlide.jsx, one 1080x1350 (4:5) feed image. Used for single image
// posts and for every slide of a carousel. Design follows the Pinterest app
// this is modelled on (photo background, dark gradient, accent word in the
// headline, brand pill, call-to-action footer) and adds carousel chrome.
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { ensureFonts } from "./fonts.js";
import { Backdrop, BrandPill, AccentText, Arrow, Check, Cross, fit, rgba, headFont, bodyFont } from "./ui.jsx";
import { StyledPost } from "./styles.jsx";

export const W = 1080, H = 1350, PAD = 84;

function TopBar({ brand, index, total, carousel }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 70, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <BrandPill brand={brand} />
      {carousel && (
        <div style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: 30, color: t.ink, background: rgba(t.dark, 0.6), borderRadius: 999, padding: "10px 24px", letterSpacing: 2 }}>
          {index + 1}<span style={{ opacity: 0.55 }}> / {total}</span>
        </div>
      )}
    </div>
  );
}

function Footer({ brand, index, total, carousel, last }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, bottom: 62, display: "flex", justifyContent: "space-between", alignItems: "center", fontFamily: bodyFont() }}>
      <div style={{ fontWeight: 600, fontSize: 32, color: rgba(t.ink, 0.85), letterSpacing: 1 }}>{brand.site}</div>
      {carousel ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {Array.from({ length: total }, (_, i) => <div key={i} style={{ height: 14, width: i === index ? 46 : 14, borderRadius: 999, background: i === index ? t.accent : rgba(t.ink, 0.35) }} />)}
          {!last && <div style={{ marginLeft: 18 }}><Arrow size={40} color={t.accent} /></div>}
        </div>
      ) : (
        <div style={{ fontWeight: 600, fontSize: 30, color: t.accent }}>@{brand.handle}</div>
      )}
    </div>
  );
}

const Kicker = ({ t, children }) => (
  <div style={{ display: "inline-block", alignSelf: "flex-start", background: t.accent, color: t.dark, fontFamily: headFont(t), fontWeight: 800, fontSize: 28, letterSpacing: 3, textTransform: "uppercase", padding: "12px 26px", borderRadius: 12, marginBottom: 30 }}>{children}</div>
);

function Cover({ brand, slide, kicker, total }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, bottom: 190 }}>
      <Kicker t={t}>{kicker}</Kicker>
      <div style={{ fontFamily: headFont(t), fontWeight: 800, lineHeight: 1.03, color: t.ink, fontSize: fit(slide.headline, { max: 112, min: 74, short: 22, long: 72 }), textShadow: `0 4px 30px ${rgba(t.dark, 0.6)}` }}>
        <AccentText text={slide.headline} accent={t.accent} accentWords={2} />
      </div>
      {slide.body && <div style={{ fontFamily: bodyFont(), fontWeight: 400, fontSize: 42, lineHeight: 1.3, color: rgba(t.ink, 0.88), marginTop: 30, maxWidth: 880 }}>{slide.body}</div>}
      {total > 1 && (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 18, marginTop: 44, background: t.accent, color: t.dark, borderRadius: 999, padding: "22px 40px", fontFamily: headFont(t), fontWeight: 800, fontSize: 38, letterSpacing: 2 }}>
          SWIPE <Arrow size={46} color={t.dark} />
        </div>
      )}
    </div>
  );
}

function Point({ brand, slide, kicker, single }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 250, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      {slide.num ? (
        <div style={{ width: 150, height: 150, borderRadius: 999, background: t.accent, color: t.dark, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: 92, marginBottom: 44, boxShadow: `0 12px 50px ${rgba(t.accent, 0.45)}` }}>{slide.num}</div>
      ) : <Kicker t={t}>{kicker}</Kicker>}
      <div style={{ fontFamily: headFont(t), fontWeight: 800, lineHeight: 1.08, color: t.ink, fontSize: fit(slide.headline, { max: single ? 100 : 88, min: 54, short: 20, long: 80 }) }}>
        <AccentText text={slide.headline} accent={t.accent} accentWords={single ? 2 : 1} />
      </div>
      {slide.body && <div style={{ fontFamily: bodyFont(), fontSize: single ? 46 : 42, lineHeight: 1.32, color: rgba(t.ink, 0.88), marginTop: 36 }}>{slide.body}</div>}
    </div>
  );
}

function Steps({ brand, slide }) {
  const t = brand.theme;
  const items = slide.items.length ? slide.items : [slide.body].filter(Boolean);
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 230, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center", gap: 22 }}>
      <div style={{ fontFamily: headFont(t), fontWeight: 800, color: t.ink, fontSize: fit(slide.headline, { max: 72, min: 48, short: 22, long: 70 }), lineHeight: 1.08, marginBottom: 14 }}>
        <AccentText text={slide.headline} accent={t.accent} />
      </div>
      {items.slice(0, 5).map((it, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 26, background: rgba(t.dark, 0.62), border: `2px solid ${rgba(t.accent, 0.3)}`, borderRadius: 30, padding: "26px 34px" }}>
          <div style={{ flex: "0 0 68px", height: 68, borderRadius: 999, background: t.accent, color: t.dark, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: headFont(t), fontWeight: 800, fontSize: 38 }}>{i + 1}</div>
          <div style={{ fontFamily: bodyFont(), fontWeight: 600, fontSize: fit(it, { max: 44, min: 34, short: 24, long: 64 }), color: t.ink, lineHeight: 1.18 }}>{it}</div>
        </div>
      ))}
    </div>
  );
}

function Stat({ brand, slide }) {
  const t = brand.theme, v = slide.stat?.value || slide.headline;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 230, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-start" }}>
      {slide.stat && <div style={{ fontFamily: headFont(t), fontWeight: 800, fontSize: 44, letterSpacing: 4, textTransform: "uppercase", color: rgba(t.ink, 0.8), marginBottom: 10 }}>{slide.headline}</div>}
      <div style={{ fontFamily: headFont(t), fontWeight: 800, color: t.accent, lineHeight: 1, fontSize: fit(v, { max: 280, min: 130, short: 4, long: 12 }), textShadow: `0 10px 60px ${rgba(t.accent, 0.35)}` }}>{v}</div>
      <div style={{ fontFamily: bodyFont(), fontWeight: 600, fontSize: 56, lineHeight: 1.2, color: t.ink, marginTop: 20 }}>{slide.stat?.label || ""}</div>
      {slide.body && <div style={{ fontFamily: bodyFont(), fontSize: 40, lineHeight: 1.3, color: rgba(t.ink, 0.82), marginTop: 28 }}>{slide.body}</div>}
    </div>
  );
}

const stripLabel = (s) => String(s || "").replace(/^\s*(myth|fact)\s*[:\-–]\s*/i, "").trim();
function Myth({ brand, slide }) {
  const t = brand.theme, [m, f] = [stripLabel(slide.items[0]), stripLabel(slide.items[1])];
  const Card = ({ label, color, text, icon, strike }) => (
    <div style={{ background: rgba(t.dark, 0.66), border: `3px solid ${rgba(color, 0.75)}`, borderRadius: 36, padding: "34px 40px" }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 14, background: color, color: "#06100f", borderRadius: 14, padding: "10px 24px 10px 16px", fontFamily: headFont(t), fontWeight: 800, fontSize: 32, letterSpacing: 4 }}>{icon}{label}</div>
      <div style={{ fontFamily: bodyFont(), fontWeight: strike ? 400 : 600, fontSize: fit(text, { max: 56, min: 38, short: 30, long: 90 }), lineHeight: 1.22, color: strike ? rgba(t.ink, 0.72) : t.ink, marginTop: 24, textDecoration: strike ? "line-through" : "none", textDecorationThickness: 4 }}>{text}</div>
    </div>
  );
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 230, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center", gap: 30 }}>
      <div style={{ fontFamily: headFont(t), fontWeight: 800, color: t.ink, fontSize: 84, lineHeight: 1.05, marginBottom: 8 }}><AccentText text={slide.headline || "Myth or fact?"} accent={t.accent} /></div>
      <Card label="MYTH" color="#ff7a7a" text={m} strike icon={<Cross size={30} color="#06100f" stroke={7} />} />
      <Card label="FACT" color={t.accent} text={f} icon={<Check size={30} color="#06100f" stroke={7} />} />
    </div>
  );
}

function Quote({ brand, slide }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 230, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <svg width="150" height="120" viewBox="0 0 150 120" style={{ marginBottom: 20 }}><path d="M0 120V60Q0 6 54 0v26Q30 34 30 60h28v60zM84 120V60Q84 6 138 0v26q-24 8-24 34h28v60z" fill={t.accent} /></svg>
      <div style={{ fontFamily: headFont(t), fontWeight: 600, fontSize: fit(slide.headline, { max: 82, min: 50, short: 30, long: 110 }), lineHeight: 1.18, color: t.ink }}>{slide.headline}</div>
      {slide.body && <div style={{ fontFamily: bodyFont(), fontSize: 38, color: t.accent, marginTop: 34, fontWeight: 600 }}>{slide.body}</div>}
    </div>
  );
}

function Cta({ brand, slide }) {
  const t = brand.theme;
  return (
    <div style={{ position: "absolute", left: PAD, right: PAD, top: 240, bottom: 190, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", textAlign: "center" }}>
      <div style={{ fontFamily: headFont(t), fontWeight: 800, color: t.ink, lineHeight: 1.06, fontSize: fit(slide.headline, { max: 96, min: 60, short: 22, long: 60 }) }}>
        <AccentText text={slide.headline} accent={t.accent} accentWords={2} />
      </div>
      {slide.body && <div style={{ fontFamily: bodyFont(), fontSize: 42, lineHeight: 1.3, color: rgba(t.ink, 0.86), marginTop: 34, maxWidth: 820 }}>{slide.body}</div>}
      <div style={{ marginTop: 56, background: t.accent, color: t.dark, borderRadius: 999, padding: "30px 72px", fontFamily: headFont(t), fontWeight: 800, fontSize: 52, boxShadow: `0 16px 60px ${rgba(t.accent, 0.4)}` }}>{brand.site}</div>
      <div style={{ marginTop: 46, fontFamily: bodyFont(), fontWeight: 600, fontSize: 34, letterSpacing: 5, color: rgba(t.ink, 0.75) }}>SAVE  •  SHARE  •  FOLLOW</div>
    </div>
  );
}

export function PostSlide({ brand, slide, index = 0, total = 1, photo = null, mode = "image", kicker = "Tip" }) {
  useMemo(() => ensureFonts(), []);
  if (["meme", "tweet", "checklist"].includes(slide.variant)) return <StyledPost brand={brand} slide={slide} />;
  const carousel = mode === "carousel" && total > 1;
  const kind = slide.kind;
  const last = index === total - 1;
  const body = kind === "cover" ? <Cover brand={brand} slide={slide} kicker={kicker} total={carousel ? total : 1} />
    : kind === "steps" ? <Steps brand={brand} slide={slide} />
    : kind === "stat" ? <Stat brand={brand} slide={slide} />
    : kind === "myth" ? <Myth brand={brand} slide={slide} />
    : kind === "quote" ? <Quote brand={brand} slide={slide} />
    : kind === "cta" ? <Cta brand={brand} slide={slide} />
    : <Point brand={brand} slide={slide} kicker={kicker} single={!carousel} />;
  return (
    <AbsoluteFill style={{ width: W, height: H, overflow: "hidden", background: brand.theme.bg }}>
      <Backdrop brand={brand} photo={photo} w={W} h={H} strength={kind === "cover" ? "cover" : "text"} />
      <TopBar brand={brand} index={index} total={total} carousel={carousel} />
      {body}
      <Footer brand={brand} index={index} total={total} carousel={carousel} last={last} />
    </AbsoluteFill>
  );
}
