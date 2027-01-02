# Brand Content Engine

Automatic Facebook + Instagram content for **two brands**, each a Facebook Page
with its Instagram account attached:

| Page | Brand | Content focus |
|---|---|---|
| **KleanLedger** | Invoicing and payment tracking for Nigerian SMEs | getting paid faster, invoicing basics, cash flow, SME money habits, the product |
| **Zeecomedia** | Web development and digital marketing agency, Lagos | website tips, SEO, social media, AI video, business-owner mistakes, services |

Every day, for each page, the engine creates and posts **4-5 pieces of content**
(default 5): images, swipeable carousels and short voiced Reels. Ideas come from
**Google Trends**; images are designed like the Pinterest Content Manager you
shared (stock photo + dark gradient + accent-word headline + brand pill + call to
action); videos are rendered with **Remotion**, the same renderer as the history
series engine.

## A day on one page (default: 5 posts, 1 reel)

| Window (Lagos) | Format | Random time inside the window |
|---|---|---|
| Morning 07:00-09:00 | Image | e.g. 08:43 |
| Midday 10:30-12:30 | **Reel** (voiceover + music) | e.g. 10:59 |
| Afternoon 13:30-15:30 | **Carousel** (5-7 slides) | e.g. 13:44 |
| Evening 17:00-19:00 | Image | e.g. 17:14 |
| Night 20:00-22:00 | Image | e.g. 21:10 |

4 posts/day drops the night slot. `REELS_PER_DAY` can be 0, 1 or 2. Times are
random inside each window but stable (seeded by page + date + window), and the
two pages never post at the same moment. If you deploy at 3pm the missed slots
are moved to the next free times, so the first day still gets its posts.

## How it works

```
Google Trends signals ──► Ideas tab (insight per idea) ──► daily planner ──► render ──► post
 (Nigeria + US related      Gemini turns signals into        every 10 min:     GitHub Actions   Facebook Page +
  queries, trending         on-brand ideas, or offline       4-5 slots/day     + Remotion       Instagram account
  searches, news)           evergreen ideas annotated        per page          JPEG slides /    (per-page tokens)
                            with the best matching signal                      MP4 reel
```

1. **Ideas** (`netlify/lib/signals.mjs`, `ideas.mjs`): for each brand it collects
   Google Trends **rising and top related queries** for the brand's topics
   (Nigeria and US), **on-topic trending searches** and **Google News**. Anything
   about tragedy, crime, politics, religion, celebrity gossip or betting is
   dropped. With `GEMINI_API_KEY`, Gemini writes ideas from those signals. Without
   it, a bank of 20+ ready-made evergreen ideas per brand is shown, each
   annotated with the best-matching live signal. Every idea carries an
   **insight** ("Breakout search related to 'invoice' in Nigeria"). Refreshes
   every 3 hours, or press *Refresh*.
2. **Planner** (`planner.mjs`, `engine.mjs`): every 10 minutes it makes sure today
   and tomorrow have their slots, picks the hottest unused ideas that suit each
   slot's format (never the same topic back to back), and sends items due within
   20 hours to the renderer. Ideas used 14+ days ago are recycled so scheduling
   can never stall.
3. **Render** (`worker/`, GitHub Actions): Gemini writes the post in the brand's
   voice (or the idea's own tips are used), stock photos are fetched (Pexels, then
   Pixabay), Remotion renders **1080x1350 JPEGs** (Instagram accepts JPEG) or a
   **720x1280 MP4** with Gemini voiceover and music, and everything is uploaded
   to Cloudinary. About a minute per item.
4. **Post** (`poster.mjs`, `meta.mjs`): at the scheduled time the item goes to the
   brand's own Facebook Page and Instagram account: photo / multi-photo / Reel on
   Facebook, image / carousel / Reel on Instagram. Each platform has its own
   caption (Facebook carries the link, Instagram says "link in bio"). One
   platform failing never blocks the other, and a retry never double-posts.
5. **Tidy up**: media is deleted from Cloudinary 3 days after posting; records
   after 3 weeks.

## The two pages in the browser

- **Ideas**: Google Trends insights (rising, trending, news, top), the idea cards
  with why-now, tips, format and strength; **Post next** schedules one right away.
- **Schedule**: a day-by-day timeline for both pages with previews, captions,
  Approve, Post now, Retry, Regenerate, Reschedule, Skip; per page you can pause
  automation, switch 4/5 posts, 0-2 reels, platforms, and turn on **review mode**
  (drafts wait for your approval before they are rendered and posted).

## Try it locally (no accounts needed)

```
npm install && (cd worker && npm install)
npm test                                 # 5 suites, 38 tests, no network
npm run dev                              # UI + real API handlers on seeded data: http://localhost:8888
cd worker && node tools/preview-stills.mjs   # render the design previews
```

## Deploy

Follow **DEPLOY-CHECKLIST.md** (GitHub repo, GitHub App, Netlify, Meta tokens for
both Pages). Every variable is listed in **.env.example**.

## Honest limits

- **Tested with mocks, not your live accounts.** The scheduler, planner, content
  repair, Graph API call shapes (photo, multi-photo, IG image/carousel/Reel),
  Cloudinary signing and the whole worker flow (including real Remotion renders)
  are tested here. I could not call Google Trends, Gemini, Pexels, Cloudinary,
  GitHub or Meta from this sandbox, so the first real run is your integration
  test: queue one item and watch it end to end before trusting the schedule.
- **AI can get facts wrong.** Prompts forbid invented numbers, customers and
  tax/legal advice, but use **review mode** until you trust the output. Tax and
  compliance topics in particular should be checked.
- **Without `GEMINI_API_KEY`** the engine still posts (tips from the idea bank,
  silent reels), but the ideas repeat after about two weeks. With a key you get
  fresh trend-based ideas, better copy and a voiceover.
- **Google Trends has no official API.** The free route can be rate-limited from
  server IPs; the Ideas tab then shows which sources failed and falls back to
  evergreen ideas. Set `SERPAPI_KEY` for a reliable route.
- **Meta rules.** Standard Access lets an app post to Pages and Instagram accounts
  its own admins/testers control, which covers your two pages. Posting for other
  people's pages needs Meta App Review. Page tokens must be long-lived; Instagram
  allows about 100 API-published posts per 24 hours (you use ~5 per day per page).
- **Stock photos** are used under Pexels/Pixabay licences; credits are stored on
  each item. If no photo is found the slide uses a branded pattern.
- **Brand colours** are set in `netlify/lib/brands.mjs` (navy and blue for
  KleanLedger, plum for Zeecomedia). `KL_ACCENT` / `ZC_ACCENT` and `KL_BG` /
  `ZC_BG` override them, so leave those unset. After a change, unposted renders
  that are not yet due are redone automatically.
- **GitHub Actions minutes:** ~10 items a day is roughly 15-20 minutes a day,
  well inside the free allowance for a public repo or the 2,000 free minutes for
  a private one.
