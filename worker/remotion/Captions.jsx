// Short caption chunks, timed across each scene's voiceover by character count.
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { bodyFont } from "./ui.jsx";

export function Captions({ scenes, accent }) {
  const { fps } = useVideoConfig(), now = useCurrentFrame() / fps;
  const s = scenes.find((x) => now >= x.start && now < x.start + x.duration);
  if (!s?.narration || !s.voiceDuration) return null;
  const words = s.narration.split(" "), total = s.narration.length + 1;
  const spot = ((now - s.voiceStart) / s.voiceDuration) * total;
  if (spot < 0 || spot > total) return null;
  let at = 0, live = words.length - 1;
  for (let i = 0; i < words.length; i++) { at += words[i].length + 1; if (spot < at) { live = i; break; } }
  const first = live - (live % 3);
  return (
    <div style={{ position: "absolute", left: 30, right: 30, bottom: 84, textAlign: "center" }}>
      <span style={{ display: "inline-block", background: "rgba(0,0,0,.82)", borderRadius: 18, padding: "10px 22px", fontFamily: bodyFont(), fontWeight: 800, fontSize: 40, color: "#fff" }}>
        {words.slice(first, first + 3).map((w, i) => <span key={i} style={{ color: first + i === live ? accent : undefined }}>{i ? " " : ""}{w}</span>)}
      </span>
    </div>
  );
}
