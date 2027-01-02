// writer.mjs, Gemini writes the post (slides or reel scenes) for one idea,
// in the brand's voice; validateContent repairs the result. If there is no AI
// key, or Gemini fails, the idea's own tips become the content (clearly
// labelled), so a post is always produced.
import { brandById, brandBrief } from "../../netlify/lib/brands.mjs";
import { validateContent, fallbackContent } from "../../netlify/lib/spec.mjs";
import { llmJsonMeta, anyProvider } from "../../netlify/lib/llm.mjs";

const RULES = `Rules:
- Never use em dashes or en dashes. Use commas or full stops.
- Write in the brand voice, in plain English for busy business owners. Short, concrete, useful. No filler, no hype.
- Only state facts about the business that appear in the brand facts. Never invent statistics, prices, customers, results or testimonials. No tax/legal advice stated as certain fact.
- Use the idea's tips; you may sharpen the wording and add a short, accurate example, but do not contradict them.
- "photoQuery": 2-4 plain English words for a stock photo that would suit the slide (a place, object or person doing something; no brand names, no text).
- "hashtags": 4-6 relevant lowercase words without #.`;

function formatSpec(format) {
  if (format === "image") return `Create ONE image post (exactly 1 slide). Choose the best slide kind for the idea: "point" (a punchy tip: headline up to 60 chars, body up to 150), "myth" (headline "Myth or fact?"; items = ["Myth: ...", "Fact: ..."]), "stat" (only if the idea has a real, safe number: stat {value, label}) or "quote".
Return ONLY JSON: {"title": "...", "hook": "...", "caption": "2-4 short sentences for the post text, ending with a question or a clear next step", "hashtags": ["..."], "slides": [{"kind": "point", "headline": "...", "body": "...", "items": [], "stat": null, "meme": {"no": "the common bad habit, max 9 words", "yes": "the better move, max 9 words"}, "photoQuery": "..."}]}`;
  if (format === "carousel") return `Create a CAROUSEL of 6-7 slides: slide 1 kind "cover" (headline up to 60 chars that promises the value, body = a short hook), then 4-5 content slides of kind "point" (headline up to 66 chars = the tip itself; body optional up to 120 chars with a short reason or example; use kind "steps" with 3-4 "items" for a how-to, or "stat"/"myth" where it really fits), and a last slide of kind "cta".
Return ONLY JSON: {"title": "...", "hook": "...", "caption": "3-5 short sentences summarising what the carousel teaches, ending with a question or 'save this'", "hashtags": ["..."], "slides": [{"kind": "cover|point|steps|stat|myth|cta", "headline": "...", "body": "...", "items": [], "stat": null, "photoQuery": "..."}]}`;
  return `Create a REEL of 6-7 scenes, 25-35 seconds when spoken. Scene 1 kind "hook" (the first spoken line stops the scroll: under 14 words), then 3-5 scenes of kind "point" or "steps", and a final "cta" scene. "narration" is what the voice says (max 26 words, natural spoken English, no hashtags, no emojis); "headline" is the on-screen text (max 7 words, may paraphrase the narration); "sub" is optional small text.
Return ONLY JSON: {"title": "...", "hook": "...", "caption": "2-4 short sentences for the post text", "hashtags": ["..."], "compare": {"bad": "the old or costly way, max 7 words", "good": "the better way, max 7 words"}, "scenes": [{"kind": "hook|point|steps|stat|cta", "narration": "...", "headline": "...", "sub": "", "items": [], "photoQuery": "..."}]}`;
}

export function buildWriterPrompt(brand, idea, format) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const pillar = b.pillars.find((p) => p.id === idea.pillar);
  return `${brandBrief(b)}

IDEA: ${idea.title}
Hook: ${idea.hook || ""}
Content pillar: ${pillar ? `${pillar.id} (${pillar.label})` : idea.pillar}
Tips to cover: ${(idea.points || []).map((p, i) => `${i + 1}) ${p}`).join(" ")}
Closing thought: ${idea.takeaway || ""}
Why it is timely: ${idea.insight?.why || idea.insight?.signal || "evergreen"}
Call to action to end with: ${b.cta.primary}

${formatSpec(format)}

${RULES}`;
}

/** -> { spec, aiProvider, note }, never throws. */
export async function writeContent({ brand, idea, format, llm = llmJsonMeta, hasAi = anyProvider }) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const repair = (raw) => validateContent(raw, { brand: b, format, idea });
  if (!hasAi()) return { spec: repair(fallbackContent(b, idea, format)), aiProvider: "none", note: "No GEMINI_API_KEY: content built directly from the idea's tips." };
  try {
    const { data, model } = await llm(buildWriterPrompt(b, idea, format), 0.7);
    const spec = repair(data);
    if (spec.warnings.some((w) => /no (slides|scenes)/.test(w))) return { spec, aiProvider: `Gemini ${model} (partly repaired)`, note: "Gemini's reply was unusable; built from the idea's tips." };
    return { spec, aiProvider: `Gemini ${model}`, note: spec.warnings.join("; ") || null };
  } catch (e) {
    return { spec: repair(fallbackContent(b, idea, format)), aiProvider: "fallback", note: `Gemini failed (${String(e.message).slice(0, 160)}); content built from the idea's tips.` };
  }
}
