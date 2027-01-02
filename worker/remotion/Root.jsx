// Root.jsx, composition registry. worker/run.mjs selects these by id:
//   PostSlide  1080x1350 still  (single image + every carousel slide)
//   BrandReel  720x1280 @30fps  (duration from props.durationSec)
import React from "react";
import { Composition } from "remotion";
import { PostSlide, W, H } from "./PostSlide.jsx";
import { BrandReel, RW, RH, FPS } from "./BrandReel.jsx";
import { BRANDS } from "../../netlify/lib/brands.mjs";

const toBrand = (b) => ({ id: b.id, name: b.name, site: b.site, handle: b.handle, theme: b.theme });
const demoSlide = { kind: "cover", num: null, headline: "5 things every invoice must have", body: "Is your invoice missing something?", items: [], stat: null };
const demoScenes = [
  { kind: "hook", headline: "Client late again?", sub: "", items: [], stat: null, photo: null, start: 0, duration: 3 },
  { kind: "point", headline: "Remind them 2 days before the due date", sub: "", items: [], stat: null, photo: null, start: 3, duration: 3.5 },
  { kind: "cta", headline: "Try KleanLedger", sub: "", items: [], stat: null, photo: null, start: 6.5, duration: 3 },
];

export const RemotionRoot = () => (
  <>
    <Composition id="PostSlide" component={PostSlide} width={W} height={H} fps={30} durationInFrames={1}
      defaultProps={{ brand: toBrand(BRANDS.kleanledger), slide: demoSlide, index: 0, total: 6, photo: null, mode: "carousel", kicker: "5 tips" }} />
    <Composition id="BrandReel" component={BrandReel} width={RW} height={RH} fps={FPS} durationInFrames={FPS * 10}
      defaultProps={{ brand: toBrand(BRANDS.zeecomedia), scenes: demoScenes, audio: null, music: null, hasVoice: false, durationSec: 10 }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.max(FPS * 3, Math.ceil((props.durationSec || 10) * FPS)) })} />
  </>
);
