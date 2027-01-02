// brands.mjs, the two Facebook Pages (each with its Instagram account
// attached) this engine runs. Everything brand-specific lives here: voice,
// content pillars, visual theme, Google Trends seeds, posting credentials.
// Add a third brand by adding one more entry and its <PREFIX>_* env vars.
//
// Per-brand environment variables (prefix KL_ for KleanLedger, ZC_ for
// Zeecomedia):
//   <P>_FB_PAGE_ID, <P>_FB_PAGE_ACCESS_TOKEN   Facebook Page (long-lived Page token)
//   <P>_IG_USER_ID                              Instagram professional account id attached to the Page
//   <P>_IG_ACCESS_TOKEN                         optional; defaults to the Page token
//   <P>_POSTS_PER_DAY   4 or 5 (default 5)      <P>_REELS_PER_DAY 0-2 (default 1)
//   <P>_AUTO            on|off (default on)     <P>_PLATFORMS facebook,instagram (default both)
//   <P>_LINK            link used in captions   <P>_ACCENT / <P>_BG  hex colours for images
const ENV = typeof process !== "undefined" && process.env ? process.env : {};

export const TIMEZONE = ENV.APP_TIMEZONE || "Africa/Lagos";

// Five posting windows per day (local time). Each day every brand gets one
// random time inside each of the first N windows (N = posts per day, 4 or 5),
// like the five-window scheduler in the Pinterest app this is modelled on.
export const WINDOWS = [
  { id: "morning", label: "Morning", from: "07:00", to: "09:00" },
  { id: "midday", label: "Midday", from: "10:30", to: "12:30" },
  { id: "afternoon", label: "Afternoon", from: "13:30", to: "15:30" },
  { id: "evening", label: "Evening", from: "17:00", to: "19:00" },
  { id: "night", label: "Night", from: "20:00", to: "22:00" },
];

// Which content format each window gets, for a full five-post day.
// image = single designed picture, carousel = swipeable 5-7 slides,
// reel = short vertical video with voiceover. Reels are placed in the
// windows listed here; REELS_PER_DAY (0-2) trims or adds the second one.
export const DAY_MIX = { morning: "image", midday: "reel", afternoon: "carousel", evening: "image", night: "image" };
export const SECOND_REEL_WINDOW = "evening"; // used when REELS_PER_DAY=2

export const NARRATOR = { voice: ENV.TTS_VOICE || "Kore", style: "in a warm, confident, friendly voice, clear and upbeat, like a smart friend giving a quick tip" };

export const BRANDS = {
  kleanledger: {
    id: "kleanledger",
    name: "KleanLedger",
    envPrefix: "KL",
    handle: "kleanledger",
    site: "kleanledger.com",
    link: "https://kleanledger.com",
    positioning: "KleanLedger is an invoicing and payment-tracking platform built for Nigerian small businesses and freelancers: create professional invoices, track who has paid and who has not, and keep receipts organised",
    audience: "Nigerian small-business owners, freelancers, consultants, traders and agencies who invoice clients and chase payments, mostly on Facebook and Instagram, on their phones",
    voice: "friendly, practical and direct; plain Nigerian-business English; short sentences; useful first, promotional second; Naira (₦) for money; no jargon and no hype",
    facts: [
      "KleanLedger is an invoicing and payment-tracking platform for Nigerian SMEs (kleanledger.com)",
      "You can create invoices, track payments and keep receipts in one place",
      "The subscription is ₦8,000 per month",
    ],
    avoid: [
      "tax, legal or compliance advice stated as certain fact (say 'check with an accountant' instead)",
      "invented statistics, customer names, testimonials, awards or user numbers",
      "features or integrations not listed in the brand facts",
      "guaranteed income or 'get rich' claims",
      "negative claims about named banks, fintechs or competitors",
    ],
    pillars: [
      { id: "get-paid-faster", label: "Get paid faster", weight: 24, guidance: "Practical ways to collect on time: clear payment terms, deposits, polite reminders, follow-up scripts, due dates that work." },
      { id: "invoicing-basics", label: "Invoicing basics", weight: 18, guidance: "What a good invoice contains, numbering, itemising, templates, common invoice mistakes." },
      { id: "cash-flow", label: "Cash flow & tracking", weight: 18, guidance: "Knowing who owes you, tracking payments, spotting late payers, simple weekly money habits." },
      { id: "sme-finance", label: "SME money habits", weight: 14, guidance: "Record keeping, receipts, separating business and personal money, getting records ready for an accountant. General education only." },
      { id: "product", label: "KleanLedger in action", weight: 12, guidance: "Show how KleanLedger helps (create invoices, track payments, keep receipts). Only use the brand facts. Soft call to action." },
      { id: "engage", label: "Engage & community", weight: 14, guidance: "Questions, polls, myth-vs-fact, 'tag a friend who invoices', relatable small-business moments." },
    ],
    keywords: ["invoice", "invoicing", "payment", "payments", "receipt", "receipts", "cash flow", "cashflow", "freelance", "freelancer", "small business", "sme", "smes", "customers", "debt", "late payment", "bookkeeping", "accounting", "tax", "vat", "naira", "pos", "transfer", "fintech", "paystack", "client", "clients", "business owner", "entrepreneur"],
    trendSeeds: [
      { q: "invoice", pillar: "invoicing-basics" }, { q: "invoice template", pillar: "invoicing-basics" },
      { q: "how to get paid", pillar: "get-paid-faster" }, { q: "late payment", pillar: "get-paid-faster" },
      { q: "small business tips", pillar: "sme-finance" }, { q: "bookkeeping", pillar: "sme-finance" },
      { q: "cash flow", pillar: "cash-flow" }, { q: "freelance payments", pillar: "cash-flow" },
    ],
    newsQueries: ["Nigeria small business payments", "Nigeria SME tax OR FIRS small business", "invoicing OR bookkeeping small business", "Nigeria freelancers payment"],
    hashtags: ["kleanledger", "invoicing", "smallbusinessnigeria", "nigeriasme", "getpaid", "cashflow"],
    cta: { primary: "Try KleanLedger at kleanledger.com", soft: "Save this for your next invoice", engage: "Tell us in the comments 👇" },
    theme: { bg: "#0d1526", bg2: "#17264f", accent: "#5b8cff", accent2: "#ffd166", ink: "#f7f9ff", dark: "#0a1020", font: "inter", gradient: "linear-gradient(160deg,#0d1526 0%,#17264f 55%,#2f62e0 100%)" },
    stockFallbackQuery: "small business owner laptop",
    tts: { voice: "Kore" },
  },

  zeecomedia: {
    id: "zeecomedia",
    name: "Zeecomedia",
    envPrefix: "ZC",
    handle: "zeecomedia",
    site: "zeecomedia.net",
    link: "https://zeecomedia.net",
    positioning: "Zeecomedia Tech Enterprises is a Lagos-based web development and digital marketing agency: websites, web apps and mobile apps, SEO and AEO (answer engine optimisation), social media content and ads, and short AI-generated videos for businesses",
    audience: "Nigerian business owners, startups and brands that need a website, more customers online, better social media and affordable video content, on Facebook and Instagram",
    voice: "confident, helpful and modern; plain English for non-technical business owners; practical tips first; proud of Lagos but not parochial; never pushy",
    facts: [
      "Zeecomedia is a web development and digital marketing agency based in Lagos, Nigeria (zeecomedia.net)",
      "Services include websites, web apps, mobile app development, SEO, AEO (answer engine optimisation), social media content and ads, and short AI videos",
      "There is a free short AI video offer for businesses: zeecomedia.net/whatsapp",
    ],
    avoid: [
      "invented clients, case studies, results, rankings or testimonials",
      "guaranteed rankings, followers, sales or ROI",
      "prices not listed in the brand facts",
      "technical jargon without a plain-English explanation",
      "negative claims about named competitors or platforms",
    ],
    pillars: [
      { id: "web-tips", label: "Website tips", weight: 20, guidance: "Why a business website matters, what converts visitors, speed, mobile, trust signals, common website mistakes." },
      { id: "seo-visibility", label: "SEO & being found", weight: 16, guidance: "Local SEO basics, Google Business Profile, keywords in plain English, being found when customers search." },
      { id: "social-marketing", label: "Social media & ads", weight: 18, guidance: "Facebook and Instagram content that works, posting rhythm, hooks, simple ad tips, mistakes to avoid." },
      { id: "ai-video", label: "AI video for business", weight: 16, guidance: "Short videos for small businesses, what to say in 20 seconds, how AI video makes content affordable. Mention the free short AI video offer sometimes." },
      { id: "founder-mistakes", label: "Business owner mistakes", weight: 12, guidance: "Common online-presence mistakes owners make and the quick fix. Myths vs facts." },
      { id: "mobile-apps", label: "Mobile apps", weight: 12, guidance: "When a business needs an app and when a website is enough, planning a first version, common app mistakes. Plain English." },
      { id: "aeo", label: "AEO & AI answers", weight: 10, guidance: "Being found in AI answers: clear question-and-answer content, accurate business details, structured pages. Never promise a mention or ranking." },
      { id: "offer", label: "Services & offer", weight: 10, guidance: "Soft, honest promotion of Zeecomedia services using only the brand facts; invite a conversation." },
      { id: "engage", label: "Engage & community", weight: 8, guidance: "Questions, polls, this-or-that, 'rate this website idea', relatable agency/business moments." },
    ],
    keywords: ["website", "web design", "web development", "seo", "google", "social media", "facebook", "instagram", "ads", "marketing", "digital marketing", "branding", "ai", "video", "reels", "content", "online", "ecommerce", "e-commerce", "startup", "landing page", "app", "mobile app", "android", "ios", "aeo", "answer engine", "ai search", "chatgpt", "tiktok", "whatsapp", "customers", "leads"],
    trendSeeds: [
      { q: "website design", pillar: "web-tips" }, { q: "mobile app development", pillar: "mobile-apps" }, { q: "answer engine optimization", pillar: "aeo" }, { q: "seo tips", pillar: "seo-visibility" },
      { q: "instagram reels", pillar: "social-marketing" }, { q: "facebook ads", pillar: "social-marketing" },
      { q: "ai video", pillar: "ai-video" }, { q: "digital marketing", pillar: "social-marketing" },
      { q: "google business profile", pillar: "seo-visibility" }, { q: "chatgpt for business", pillar: "ai-video" },
    ],
    newsQueries: ["web design OR web development trends", "Instagram OR Facebook algorithm update", "SEO OR Google search update", "AI video OR AI tools small business", "Nigeria digital marketing", "mobile app development small business", "answer engine optimization OR AI search"],
    hashtags: ["zeecomedia", "webdesign", "digitalmarketing", "seotips", "aeo", "mobileapps", "aivideo", "lagosbusiness"],
    cta: { primary: "Talk to Zeecomedia at zeecomedia.net", soft: "Save this for your next website update", engage: "What would you add? Tell us below 👇" },
    theme: { bg: "#1b0f1e", bg2: "#4b254c", accent: "#b980b9", accent2: "#ffd166", ink: "#fcf7fc", dark: "#150c17", font: "poppins", gradient: "linear-gradient(160deg,#1b0f1e 0%,#4b254c 55%,#9b4a9b 100%)" },
    stockFallbackQuery: "web design laptop office",
    tts: { voice: "Puck" },
  },
};

export const BRAND_IDS = Object.keys(BRANDS);
export const brandById = (id) => BRANDS[String(id || "").toLowerCase()] || null;
export const allBrands = () => BRAND_IDS.map((id) => BRANDS[id]);

const num = (v, d) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const on = (v, d) => (v === undefined || v === "" ? d : /^(1|true|yes|on)$/i.test(String(v)));

/** The generic FB_ and IG_ env the shared Meta modules read, built from the brand prefixed vars. */
export function brandEnv(brand, env = ENV) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const p = b.envPrefix;
  const pageToken = env[`${p}_FB_PAGE_ACCESS_TOKEN`] || "";
  return {
    FB_PAGE_ID: env[`${p}_FB_PAGE_ID`] || "",
    FB_PAGE_ACCESS_TOKEN: pageToken,
    IG_USER_ID: env[`${p}_IG_USER_ID`] || "",
    IG_ACCESS_TOKEN: env[`${p}_IG_ACCESS_TOKEN`] || pageToken,
    FB_GRAPH_VERSION: env.FB_GRAPH_VERSION || "v27.0",
    IG_GRAPH_VERSION: env.IG_GRAPH_VERSION || env.FB_GRAPH_VERSION || "v27.0",
    FB_UPLOAD_SOURCE: env.FB_UPLOAD_SOURCE || "binary",
    FB_POLL_MS: env.FB_POLL_MS, IG_POLL_MS: env.IG_POLL_MS, IG_MAX_POLLS: env.IG_MAX_POLLS,
    FB_IS_AI_GENERATED: env.FB_IS_AI_GENERATED || "on",
    IG_SHARE_TO_FEED: env.IG_SHARE_TO_FEED,
  };
}

export const facebookReady = (brand, env = ENV) => { const e = brandEnv(brand, env); return !!(e.FB_PAGE_ID && e.FB_PAGE_ACCESS_TOKEN); };
export const instagramReady = (brand, env = ENV) => { const e = brandEnv(brand, env); return !!(e.IG_USER_ID && e.IG_ACCESS_TOKEN); };

/** Runtime settings for one brand (4-5 posts/day, reels/day, auto on/off, platforms, theme overrides). */
export function brandSettings(brand, env = ENV) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const p = b.envPrefix;
  const postsPerDay = Math.min(5, Math.max(4, Math.floor(num(env[`${p}_POSTS_PER_DAY`] ?? env.POSTS_PER_DAY, 5))));
  const reelsPerDay = Math.min(2, Math.max(0, Math.floor(num(env[`${p}_REELS_PER_DAY`] ?? env.REELS_PER_DAY, 1))));
  const platforms = String(env[`${p}_PLATFORMS`] ?? env.PLATFORMS ?? "facebook,instagram").split(",").map((s) => s.trim().toLowerCase()).filter((s) => s === "facebook" || s === "instagram");
  const theme = { ...b.theme };
  const accent = env[`${p}_ACCENT`], bg = env[`${p}_BG`];
  if (/^#[0-9a-f]{6}$/i.test(accent || "")) theme.accent = accent;
  if (/^#[0-9a-f]{6}$/i.test(bg || "")) { theme.bg = bg; theme.bg2 = bg; theme.gradient = `linear-gradient(160deg,${bg} 0%,${bg} 100%)`; }
  return {
    postsPerDay, reelsPerDay, auto: on(env[`${p}_AUTO`] ?? env.AUTO, true),
    platforms: platforms.length ? platforms : ["facebook", "instagram"],
    link: env[`${p}_LINK`] || b.link, theme,
    review: on(env[`${p}_REVIEW`] ?? env.REVIEW, false), // true = new items wait for manual approval
  };
}

/** Connection status for the UI (never includes a token). */
export function brandStatus(brand, env = ENV) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const e = brandEnv(b, env), s = brandSettings(b, env);
  return {
    id: b.id, name: b.name, site: b.site, prefix: b.envPrefix,
    facebook: { configured: !!(e.FB_PAGE_ID && e.FB_PAGE_ACCESS_TOKEN), pageId: e.FB_PAGE_ID || null },
    instagram: { configured: !!(e.IG_USER_ID && e.IG_ACCESS_TOKEN), userId: e.IG_USER_ID || null },
    settings: s,
    missing: [
      !e.FB_PAGE_ID && `${b.envPrefix}_FB_PAGE_ID`, !env[`${b.envPrefix}_FB_PAGE_ACCESS_TOKEN`] && `${b.envPrefix}_FB_PAGE_ACCESS_TOKEN`, !e.IG_USER_ID && `${b.envPrefix}_IG_USER_ID`,
    ].filter(Boolean),
  };
}

/** Weighted pick of a pillar id; `seed` makes it deterministic. */
export function pickPillar(brand, rnd = Math.random, avoid = []) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  const pool = b.pillars.filter((p) => !avoid.includes(p.id));
  const list = pool.length ? pool : b.pillars;
  const total = list.reduce((s, p) => s + p.weight, 0);
  let r = rnd() * total;
  for (const p of list) { r -= p.weight; if (r <= 0) return p; }
  return list[list.length - 1];
}
export const pillarOf = (brand, id) => (typeof brand === "string" ? brandById(brand) : brand).pillars.find((p) => p.id === id) || null;

/** Prompt block describing a brand for Gemini (ideas + scripts). */
export function brandBrief(brand) {
  const b = typeof brand === "string" ? brandById(brand) : brand;
  return `BRAND: ${b.name} (${b.site})
What it is: ${b.positioning}.
Audience: ${b.audience}.
Voice: ${b.voice}.
Facts you may state (and ONLY these claims about the business): ${b.facts.map((f) => `- ${f}`).join(" ")}
Never: ${b.avoid.join("; ")}.
Content pillars: ${b.pillars.map((p) => `${p.id} (${p.label}: ${p.guidance})`).join(" | ")}.`;
}
