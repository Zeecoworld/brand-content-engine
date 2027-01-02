// planner.mjs, turns "4-5 posts a day per page" into concrete scheduled
// items. Pure functions (no I/O) so the whole scheduler is unit-tested.
//
// Each day, each brand gets one post in each of its first N windows
// (N = 4 or 5): a random minute inside the window (seeded by brand + date +
// window, so recomputing never moves a slot). Formats follow DAY_MIX:
// morning image, midday reel, afternoon carousel, evening image, night image
// (REELS_PER_DAY=0|1|2 adjusts the reels). Item ids are deterministic
// (`<brand>-<date>-<window>`), which makes planning idempotent.
import { WINDOWS, DAY_MIX, SECOND_REEL_WINDOW, TIMEZONE, brandById } from "./brands.mjs";
import { pickIdeas } from "./ideas.mjs";

// ---------- time zone helpers (no dependencies; DST-safe) ----------
export function tzOffsetMs(utcMs, tz = TIMEZONE) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(utcMs)).filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000;
}
export const localDate = (utcMs, tz = TIMEZONE) => new Date(utcMs + tzOffsetMs(utcMs, tz)).toISOString().slice(0, 10);
export const addDays = (dateStr, n) => new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const hmToMin = (hm) => { const [h, m] = String(hm).split(":").map(Number); return h * 60 + (m || 0); };
export function localToUtcMs(dateStr, hm, tz = TIMEZONE) {
  const [y, mo, d] = dateStr.split("-").map(Number), min = hmToMin(hm);
  const guess = Date.UTC(y, mo - 1, d, Math.floor(min / 60), min % 60);
  const o1 = tzOffsetMs(guess, tz);
  let utc = guess - o1;
  const o2 = tzOffsetMs(utc, tz);
  if (o2 !== o1) utc = guess - o2;
  return utc;
}
export const minToHm = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

// ---------- seeded randomness ----------
export function seededRandom(seed) {
  let h = 1779033703 ^ String(seed).length;
  for (let i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Format of each window for a brand's settings. */
export function formatsForDay(settings) {
  const mix = { ...DAY_MIX };
  mix.midday = settings.reelsPerDay >= 1 ? "reel" : "image";
  mix[SECOND_REEL_WINDOW] = settings.reelsPerDay >= 2 ? "reel" : "image";
  return mix;
}

/** The day's slots for a brand (before catch-up): one random time in each active window. */
export function slotsForDay({ brandId, date, settings, tz = TIMEZONE, windows = WINDOWS }) {
  const mix = formatsForDay(settings);
  return windows.slice(0, settings.postsPerDay).map((w) => {
    const rnd = seededRandom(`${brandId}:${date}:${w.id}`);
    const from = hmToMin(w.from), to = hmToMin(w.to);
    const min = from + Math.floor(rnd() * (to - from + 1));
    return { id: `${brandId}-${date}-${w.id}`, window: w.id, label: w.label, format: mix[w.id] || "image", localTime: minToHm(min), scheduledMs: localToUtcMs(date, minToHm(min), tz) };
  });
}

/**
 * Starting mid-day: slots already in the past are moved to the next free
 * times (45 min apart) so a day that is planned late still gets its posts.
 * Slots later than `endHm` local are dropped. Slots in the future never move.
 */
export function catchUp(slots, nowMs, { leadMin = 45, gapMin = 45, endHm = "22:45", date, tz = TIMEZONE } = {}) {
  const earliest = nowMs + leadMin * 60000;
  const endMs = localToUtcMs(date, endHm, tz);
  const keep = slots.filter((s) => s.scheduledMs >= earliest);
  const missed = slots.filter((s) => s.scheduledMs < earliest);
  let cursor = earliest;
  const taken = keep.map((s) => s.scheduledMs);
  const moved = [];
  for (const s of missed) {
    while (taken.some((t) => Math.abs(t - cursor) < 30 * 60000)) cursor += 15 * 60000;
    if (cursor > endMs) { moved.push({ ...s, dropped: true }); continue; }
    moved.push({ ...s, scheduledMs: cursor, caughtUp: true });
    taken.push(cursor);
    cursor += gapMin * 60000;
  }
  return [...keep, ...moved].filter((s) => !s.dropped).sort((a, b) => a.scheduledMs - b.scheduledMs);
}

const snapshotIdea = (i) => ({ id: i.id, title: i.title, hook: i.hook, pillar: i.pillar, format: i.format, points: i.points || [], takeaway: i.takeaway || "", insight: i.insight || null, source: i.source, spark: i.spark });

/**
 * Plan one brand-day. `existing` = all items (any brand/day); only this
 * brand's items for `date` count. Returns the drafts to create and the ideas
 * they used. Idempotent: windows that already have an item are skipped.
 */
export function planDay({ brand, date, settings, existing = [], ideas = [], nowMs = Date.now(), tz = TIMEZONE }) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const have = new Set(existing.filter((i) => i.brand === b.id && i.slotDate === date).map((i) => i.id));
  let slots = slotsForDay({ brandId: b.id, date, settings, tz }).filter((s) => !have.has(s.id));
  const isToday = date === localDate(nowMs, tz);
  if (date < localDate(nowMs, tz)) return { drafts: [], usedIdeaIds: [], slots: [], needIdeas: false };
  if (isToday) slots = catchUp(slots, nowMs, { date, tz });
  if (!slots.length) return { drafts: [], usedIdeaIds: [], slots: [], needIdeas: false };

  const lastPillars = existing.filter((i) => i.brand === b.id && i.idea?.pillar).sort((x, y) => String(x.scheduledAt).localeCompare(String(y.scheduledAt))).slice(-2).map((i) => i.idea.pillar);
  const picks = pickIdeas(ideas, slots.map((s) => s.format), { lastPillars });
  const drafts = [], usedIdeaIds = [];
  const sel = settings.platforms;
  slots.forEach((s, i) => {
    const idea = picks[i];
    if (!idea) return;
    usedIdeaIds.push(idea.id);
    const now = new Date(nowMs).toISOString();
    drafts.push({
      id: s.id, brand: b.id, format: s.format, window: s.window, slotDate: date, scheduledAt: new Date(s.scheduledMs).toISOString(), caughtUp: !!s.caughtUp,
      status: settings.review ? "draft" : "planned", idea: snapshotIdea(idea), spec: null, assets: null, captions: null,
      platforms: { facebook: { status: sel.includes("facebook") ? "pending" : "skipped" }, instagram: { status: sel.includes("instagram") ? "pending" : "skipped" } },
      attempts: 0, error: null, notes: [], createdAt: now, updatedAt: now,
    });
  });
  return { drafts, usedIdeaIds, slots, needIdeas: drafts.length < slots.length };
}

/** Items to send to the renderer now: planned, due within `aheadHours`, soonest first, reels first within a batch. */
export function selectForRender(items, nowMs, { aheadHours = 20, batch = 6, inFlightMax = 8 } = {}) {
  const inFlight = items.filter((i) => i.status === "rendering").length;
  const room = Math.max(0, Math.min(batch, inFlightMax - inFlight));
  if (!room) return [];
  const horizon = nowMs + aheadHours * 3600000;
  return items.filter((i) => i.status === "planned" && Date.parse(i.scheduledAt) <= horizon)
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)).slice(0, room)
    .sort((a, b) => (b.format === "reel") - (a.format === "reel") || Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}

/** Renders that never reported back: retry, then give up. */
export function recoverStale(items, nowMs, { minutes = 120, maxAttempts = 3 } = {}) {
  return items.filter((i) => i.status === "rendering" && nowMs - Date.parse(i.dispatchedAt || i.updatedAt) > minutes * 60000)
    .map((i) => ({ id: i.id, patch: i.attempts >= maxAttempts ? { status: "failed", error: `Rendering did not finish after ${i.attempts} attempts. Check the GitHub Actions run.` } : { status: "planned", error: `Render attempt ${i.attempts} timed out; retrying` } }));
}

/** Ready items whose time has come; items far past their slot are skipped rather than posted at a silly hour. */
export function dueForPosting(items, nowMs, { maxLateHours = 10 } = {}) {
  const due = [], missed = [];
  for (const i of items) {
    if (i.status !== "ready" || Date.parse(i.scheduledAt) > nowMs) continue;
    if (nowMs - Date.parse(i.scheduledAt) > maxLateHours * 3600000) missed.push(i); else due.push(i);
  }
  return { due, missed };
}

/** Planned items that should have been rendered by now but still are not (so the UI can warn). */
export const lateToRender = (items, nowMs, graceMin = 20) => items.filter((i) => ["planned", "rendering"].includes(i.status) && Date.parse(i.scheduledAt) < nowMs - graceMin * 60000);
