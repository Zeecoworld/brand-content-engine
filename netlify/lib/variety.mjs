// Picks a look from what the script says, then rotates so consecutive slots differ.
export const VIDEO_STYLES = ["classic", "kinetic", "chat", "receipt", "quiz", "beforeafter", "cashflow", "three"];
export const POST_STYLES = ["classic", "meme", "tweet", "checklist", "gif"];
const WINDOWS = ["morning", "midday", "afternoon", "evening", "night"];
const turn = (id) => {
  const m = String(id).match(/(\d{4}-\d\d-\d\d)-(\w+)/);
  return m ? Math.floor(Date.parse(m[1]) / 864e5) + Math.max(0, WINDOWS.indexOf(m[2])) : String(id).length;
};
export function pickStyle({ id, spec, idea = {}, weights = null }) {
  if (spec.format === "carousel") return "classic";
  const reel = spec.format === "reel";
  if ((reel ? VIDEO_STYLES : POST_STYLES).includes(idea.style)) {
    const missing = (idea.style === "meme" && !spec.slides[0].meme) || (["beforeafter", "cashflow"].includes(idea.style) && !spec.compare);
    if (!missing) return idea.style;
  }
  const text = JSON.stringify([spec.title, spec.hook, spec.scenes || spec.slides]).toLowerCase();
  let list;
  if (reel) {
    list = ["classic", "kinetic", "three"];
    if (/client|customer|message|whatsapp|reply|remind|ask/.test(text)) list.push("chat");
    if (/invoice|price|cost|pay|money|cash|fee|₦/.test(text)) list.push("receipt");
    if (/\?|myth|guess|which|sign/.test(text)) list.push("quiz");
    if (spec.compare) list.push(spec.brand === "kleanledger" ? "cashflow" : "beforeafter");
  } else {
    const s = spec.slides[0];
    list = ["classic", "tweet", "gif"];
    if (s.meme) list.push("meme");
    if ((idea.points || []).length >= 3) list.push("checklist");
  }
  // better performers get more turns; every style keeps at least one
  if (weights) list = [1, 2, 3].flatMap((round) => list.filter((x) => (weights[x] || 2) >= round));
  return list[turn(id) % list.length];
}
/** Extra slide data a post style needs. */
export function dressSlide(style, slide, idea = {}) {
  const items = style === "checklist" ? idea.points.slice(0, 5) : slide.items;
  return { ...slide, variant: style, items };
}
