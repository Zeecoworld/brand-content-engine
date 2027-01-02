# Deploy checklist, Brand Content Engine

One-time setup, about 60-90 minutes (most of it is Meta). Do the steps in order.

## 0. Before you start
- [ ] Two Facebook Pages (KleanLedger, Zeecomedia) that you administer.
- [ ] Each Page has an **Instagram Business or Creator account linked** (Instagram app: Settings > Account type; Facebook Page: Settings > Linked accounts).
- [ ] Accounts: GitHub, Netlify, Cloudinary (free), Google AI Studio (Gemini key, free tier), Pexels (free key, recommended), Meta for Developers.
- [ ] Replace the email placeholder in `public/contact.html` (needed for Meta app review).

## 1. GitHub repository
- [ ] Create a repo and push this project (public repos have unlimited Actions minutes).
- [ ] Settings > Secrets and variables > Actions > **Secrets**: `GEMINI_API_KEY`, `PEXELS_API_KEY` (and/or `PIXABAY_API_KEY`), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `WORKER_SECRET` (a long random string; save it), `NETLIFY_URL` (set after step 2, e.g. `https://your-site.netlify.app`).
- [ ] Optional **Variables**: `TTS_VOICE`, `RENDER_CONCURRENCY`.

## 2. Netlify site
- [ ] New site from the repo. Build command: none. Publish directory: `public`. Functions directory: `netlify/functions` (already in `netlify.toml`).
- [ ] Environment variables (see `.env.example`): `ADMIN_PASSWORD`, `WORKER_SECRET` (**same as GitHub**), `GEMINI_API_KEY`, `CLOUDINARY_*`, `APP_TIMEZONE`, `GITHUB_REPO`.
- [ ] Copy the site URL into the GitHub secret `NETLIFY_URL`.

## 3. GitHub App (lets Netlify start renders without an expiring token)
1. GitHub > Settings > Developer settings > GitHub Apps > **New GitHub App**. Name it, set the Homepage URL to your site, **untick Webhook > Active**.
2. Repository permissions: **Contents: Read and write**. Only on this account.
3. Create it, note the **App ID**, **Generate a private key** (.pem).
4. **Install App** on this repo only.
5. Netlify env: `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY_BASE64` = `base64 -w0 key.pem` (macOS: `base64 -i key.pem | tr -d '\n'`; Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("key.pem"))`). Redeploy.

## 4. Meta: tokens for both Pages (the longest step)
1. developers.facebook.com > **Create app** (type Business). Add products **Facebook Login for Business** (or Facebook Login) and keep the app in **Development mode**: you and the Page admins can post to your own Pages without App Review.
2. Open **Tools > Graph API Explorer**. Select your app, **User or Page** token, add permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish` (add `business_management` if the Pages belong to a Business Portfolio). Click **Generate Access Token** and select **both Pages and both Instagram accounts** in the dialog.
3. Make it long-lived: `GET /oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=SHORT_TOKEN`.
4. With the long-lived user token: `GET /me/accounts` returns each Page with its **id** and a **Page access token**. A Page token obtained this way from a long-lived user token does not expire. Copy them:
   - KleanLedger: `KL_FB_PAGE_ID`, `KL_FB_PAGE_ACCESS_TOKEN`
   - Zeecomedia: `ZC_FB_PAGE_ID`, `ZC_FB_PAGE_ACCESS_TOKEN`
5. Instagram ids: `GET /PAGE_ID?fields=instagram_business_account` (with that Page's token) returns `instagram_business_account.id`. Set `KL_IG_USER_ID` and `ZC_IG_USER_ID`. The Page token is used for Instagram too (no separate token needed).
6. Redeploy Netlify. Open the **Schedule** tab: both pages should show **Facebook connected / Instagram connected**. Anything missing is named under the page title.
7. If a token ever expires (error code 190 on a failed item), repeat steps 2-4 for that Page and update its env var.

## 5. First run: verify end to end (do not skip)
- [ ] Open the site, enter `ADMIN_PASSWORD`. The **Ideas** tab should show ideas immediately; press **Refresh from Google Trends** and look at the insight panels and the source chips (green = reachable).
- [ ] Set both pages to **Review first = Yes** for the first day.
- [ ] Schedule tab > **Plan now**: you should see today's and tomorrow's slots as Drafts. **Approve** one image: its status goes Planned, Rendering, Ready (about a minute; GitHub > Actions shows "Render brand content").
- [ ] Click **Preview**, check the design, captions and facts. Then **Post now** and confirm it appears on the Facebook Page and on Instagram.
- [ ] Try one carousel and one reel the same way.
- [ ] When happy, set **Review first = No**. From then on it runs by itself.

## 6. Tuning
- Posts per day, reels per day, platforms, pause: Schedule tab controls (override env).
- Brand colours: `KL_ACCENT`, `ZC_ACCENT`, `KL_BG`, `ZC_BG`.
- Posting windows: `WINDOWS` in `netlify/lib/brands.mjs`.
- Facts the AI may state about each business: `facts` in `brands.mjs` (check the ₦8,000 price and the Zeecomedia offer are still true).

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| Failed item: "code 190" | Page token expired or revoked: redo step 4 for that Page. |
| "code 10 / 200 / 283" | Token lacks a permission (step 4.2) or you are not an admin/tester of the app. |
| IG says "could not process the media" | Image is not JPEG or URL not public; check Cloudinary credentials. Retry from the item. |
| Items stay "Planned" | Netlify cannot dispatch: check `GITHUB_REPO` and the GitHub App install; the Plan now result shows the error. |
| Items stay "Rendering" > 2 h | Look at the Actions run log; the planner retries 3 times, then marks it failed. |
| Ready but never posts | Check the item's time (late items >10 h are skipped); press **Post now**. |
| Ideas show "Google Trends could not be reached" | Normal sometimes; evergreen ideas are used. Set `SERPAPI_KEY` for reliability. |
| Status updates get 403 | `WORKER_SECRET` differs between GitHub and Netlify. |
