# PostBridge — Phase 1

**One post. Every platform. One place.**

PostBridge is a freemium SaaS for scheduling and publishing one post to 12 social platforms. It has a public marketing website, real accounts and sessions, a 12-section dashboard, a universal composer, a server-side publishing queue, plan limits, media storage, an admin console, and an acceptance test suite.

## Quick start

```bash
npm install                         # install dependencies (Node 22+ / 24, uses built-in node:sqlite)
cp .env.example .env.local          # then fill the secrets below
npm run db:migrate                  # create data/postbridge.db (also runs automatically on first request)
npm run build && npm run start      # web app on http://localhost:3000
npm run worker                      # publishing worker (separate process, polls every 5 s)
```

- `npm run dev` runs the Next.js dev server on port 3000.
- The first request creates the SQLite database (`data/postbridge.db`), the media folder (`data/media/`), and the default catalog + plan settings.
- Make an admin: `npx tsx scripts/create-admin.ts you@example.com --create` (prints a random password, verifies the email, puts the workspace on Pro).
- Demo account already in the local database: `demo@postbridge.app` (admin, Pro plan). The password is stored only in the local database and is not in this repository. Delete the account or change its password before any real deployment.

### Required secrets

| Variable | Purpose |
| --- | --- |
| `APP_URL` | Public URL of the app. Used for emailed links, signed media URLs and the CSRF origin allowlist. Must match the URL you open in the browser. |
| `AUTH_SECRET` | Signs session cookies. `openssl rand -hex 32` |
| `TOKEN_ENCRYPTION_KEY` | 32-byte hex key (AES-256-GCM) for social OAuth tokens. `openssl rand -hex 32` |
| `CRON_SECRET` | Bearer secret for the worker endpoint `POST /api/cron/process` (or `?token=`). |

`.env.local` is git-ignored. `data/` is git-ignored.

### Early access offer

New accounts get the Pro plan free for 2 months while spots are open. The defaults are the first 100 accounts and 2 months (`EARLY_ACCESS_LIMIT`, `EARLY_ACCESS_MONTHS`). Set `EARLY_ACCESS_LIMIT=0` to turn the offer off (the acceptance tests expect the Free plan). When the 2 months end, the workspace moves back to the Free plan on its next request. No card and no Stripe keys are used for this offer.

## Optional configuration

### Email (SMTP)
`SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`. Without SMTP the app does not pretend to send mail: links are written to `data/outbox.log`, the API returns `verificationPath` / `resetPath`, and the UI shows the link on the page.

### Social platforms (all optional, each degrades honestly)

Each platform shows **Setup required** until its keys are set and the server restarts. "Connect" is disabled for unconfigured platforms and the API returns `409 setup_required`.

| Platform | Variables | Notes |
| --- | --- | --- |
| Facebook, Instagram | `META_APP_ID`, `META_APP_SECRET` | Scopes: `pages_manage_posts`, `pages_read_engagement`, `pages_show_list`, `instagram_basic`, `instagram_content_publish`, `business_management`. Instagram needs a Business/Creator account linked to a Facebook Page. |
| Threads | `THREADS_APP_ID`, `THREADS_APP_SECRET` | Separate Threads app. |
| TikTok | `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | Content Posting API, video only. |
| Reddit | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | Text / link posts only. |
| LinkedIn | `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET` | Member profile (`w_member_social`). Image + text. |
| Pinterest | `PINTEREST_CLIENT_ID`, `PINTEREST_CLIENT_SECRET` | Board pin, image required. |
| YouTube | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Video upload (Google OAuth). |
| X | `X_CLIENT_ID`, `X_CLIENT_SECRET` | OAuth 2.0 with PKCE. |
| Telegram | Bot token pasted in the connect dialog | No server keys needed. Bot must be an admin of the target channel. |
| Medium | Integration token pasted in the connect dialog | Medium API is write-only and limited; capabilities are shown as they are. |
| Bluesky | App password pasted in the connect dialog | Uses the public AT Protocol API. |

Register the callback URL shown in **Dashboard → Social Accounts** (also listed in the connect dialog) with each provider: `<APP_URL>/api/social/callback/<platform>`.

### AI assistant (Pro plan)
`AI_API_KEY`, `AI_BASE_URL` (default `https://api.openai.com/v1`), `AI_MODEL` (default `gpt-4o-mini`). Without a key the endpoint returns `503 ai_not_configured` and the page says so. Generations count against the Pro monthly limit.

### Stripe billing (optional)
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`. Webhook endpoint: `<APP_URL>/api/billing/webhook`. Without Stripe the billing page shows checkout as unavailable; admins can still change a workspace plan from the admin console.

## Hosting on Freebuff Sites (Cloudflare Workers)

The app deploys to Freebuff Sites as a Next.js 16.4.1 Worker (OpenNext). Production runs on Cloudflare:

- **Database**: D1 binding `DB` (tables are created on the first request). All data access is async (`src/lib/db.ts`).
- **Media files**: R2 bucket binding `FILES` (`media/<workspace>/<id>.<ext>`).
- **Secrets / vars**: `AUTH_SECRET`, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, `APP_URL` (set in Sites → Secrets).
- **Publishing**: publish-now and retry run right after the response (`ctx.waitUntil`). Scheduled posts need a scheduler that calls `POST <APP_URL>/api/cron/process` with `Authorization: Bearer $CRON_SECRET` (for example a 1-minute cron job). Workers cannot run the long-lived `npm run worker` loop; that script now calls the same cron endpoint and is for local or self-hosted servers.

When no Cloudflare bindings exist (plain Node: `next dev`, `next start`, scripts, `npm test`), `src/lib/db.ts` falls back to local SQLite `data/postbridge.db` and `src/lib/media.ts` falls back to `data/media/`, so local development and the acceptance tests work without Wrangler.

## Architecture

- **Framework**: Next.js 16.4.1 (App Router, React 19, TypeScript) + Tailwind CSS v4. Fonts: Inter + Sora. Deployed with `@opennextjs/cloudflare` (config in `open-next.config.ts`).
- **Database**: Cloudflare D1 in production, local SQLite (`node:sqlite`) as the Node fallback. Schema in `src/lib/schema.ts`, defaults/seed in `src/lib/defaults.ts`. Every query is scoped by `workspace_id` at the data layer (no database RLS).
- **Auth**: email + password (scrypt), email verification, password reset, server-side sessions (`sessions` table, signed HTTP-only cookie), optional admin flag. `src/lib/auth.ts`.
- **Security**: CSRF/origin check on state-changing requests, in-memory rate limiting per route/IP, zod validation on every input, upload sniffing (magic bytes + size/type limits), AES-256-GCM token encryption, audit log, admin checks server-side on every admin API route.
- **Social accounts**: 12 adapters in `src/lib/publishers/` (OAuth or credential login, token refresh, publish, validate). Catalog in `src/lib/platforms.ts` drives the composer limits, the platforms page and the admin readiness view.
- **Publishing**: `posts` → `post_destinations` (one per account, independent text/media) → `publishing_jobs` (one per destination, idempotency key, attempts, run time) → `publishing_attempts` (one row per try). `src/lib/publishing/engine.ts` claims due jobs, refreshes tokens, calls the adapter, retries with backoff, and marks a destination `published` **only** when the platform returns a real post ID. Otherwise it is `failed` with the platform message.
- **Worker**: the queue is processed by `POST /api/cron/process` with `Authorization: Bearer $CRON_SECRET`; `scripts/worker.ts` (`npm run worker`) calls that endpoint every 5 s for local or self-hosted servers. Workers cannot run loops, so scheduled posts on Sites need an external scheduler (cron job) that calls the endpoint. No browser timers are used anywhere.
- **Media**: workspace-scoped keys in R2 on Workers (`data/media/<workspace>/` on local Node); served to the owner through an authenticated route, or to platforms through an HMAC-signed public URL.
- **Plan limits**: stored in `platform_settings` and editable in **Admin → Plan limits**, no code change needed. Free: 1 workspace, 3 profiles, 20 publishing actions/month, 4 media per post, 25 MB per file. Pro: 5 workspaces, 10 profiles, 300 actions/month, AI 100/month, 10 media per post, 200 MB per file.

Key paths: `src/app/(marketing)` public pages · `src/app/(auth)` auth pages · `src/app/(dashboard)` dashboard · `src/app/admin` admin console · `src/app/api/*` JSON API · `src/components/*` UI.

## Tests

```bash
npm run build && npm run start     # in one terminal
npm run worker                      # in another terminal
npm test                            # scripts/test-phase1.ts, 76 checks
```

The acceptance suite drives the real HTTP API against `BASE_URL` (default `http://localhost:3000`) and checks the database where a check needs it. It expects SMTP to be unconfigured (it reads the dev verification/reset links from the API response), creates its own throw-away users, and deletes them at the end.

Last result: **76 / 76 checks passed** (auth, sessions, password reset, workspaces and plan limits, tenant isolation, media upload validation, composer, scheduling jobs, honest failure reporting, retries/attempt logs, admin APIs, admin gating, contact form, AI gating, cancellation, account deletion).

### Live Bluesky check

Save `BLUESKY_HANDLE` (for example `you.bsky.social`) and `BLUESKY_APP_PASSWORD` (from Bluesky Settings → App passwords) in `.env.local` or in project secrets. Then run:

```bash
npm run verify:bluesky
```

This uses the normal API and worker path against `LIVE_BASE_URL` (default `http://localhost:3000`). It creates a throw-away PostBridge user, connects the real Bluesky account, publishes a real post, waits for the stored post ID, reads the post back from Bluesky's public API, and deletes the throw-away user. The published Bluesky post stays live. SMTP must be unset so the script can read the dev verification link.

## Development report

### Completed
- Public website: Home, Features, How It Works, Platforms (live catalog), Pricing, Privacy, Terms, Contact (stores messages). Responsive header with mobile menu.
- Auth: register, email verification (single-use tokens), login, logout, forgot/reset password, session revocation, account deletion with password confirmation.
- Dashboard (12 sections): Overview, Create Post (composer), Social Accounts, Content Calendar, Drafts, Scheduled, Published, Failed, Analytics, AI Assistant, Billing, Settings, Help. Mobile layout included.
- Composer: master caption + per-destination overrides, hashtags, link, title, media library (upload, validation, signed public URL), per-platform validation and limits, save draft / schedule / publish now.
- Publishing: server-side queue and worker, per-destination statuses, retries with backoff, attempt logs, cancel schedule, retry failed destination. Nothing is marked published without a platform post ID.
- Social accounts for 12 platforms: OAuth connect flow with state + PKCE where required, encrypted tokens, token refresh/validate, credential login for Telegram, Medium and Bluesky; honest "Setup required" status with the exact missing variables.
- Admin console: users (verify, set plan, delete), subscriptions, plan limits, integrations, publishing errors, usage, announcements, contact messages. All admin APIs check the admin flag on the server.
- Security: CSRF origin check, rate limits, zod input validation, upload sniffing, encrypted tokens, tenant scoping on every query, audit log, security headers, no secrets in client bundles.
- Docs: `.env.example`, this README.

### Checked and seen working
- `npx tsc --noEmit` clean; `npm run build` exit 0.
- `npm test`: 76 / 76 passed against the production build with the worker running.
- Browser check at desktop (1440) and mobile (390): home, pricing, platforms, features, how-it-works, privacy, terms, contact, register → verify → login, dashboard overview, composer (saved a draft), drafts list, accounts, calendar, scheduled, published, analytics, assistant, billing, settings, help, admin console. No page errors, no horizontal overflow.
- Real failures were observed end-to-end: invalid Telegram/Bluesky tokens end as `failed` with the provider message; AI without a key returns `ai_not_configured`.

### Not verified (needs credentials you must add)
- Live OAuth and live publishing for all 12 networks: no platform app credentials exist on this machine. Adapters are written to each platform's documented API, but no real post has been sent to any network.
- Stripe checkout, portal and webhook: no Stripe keys.
- SMTP delivery and AI generation: no SMTP server, no AI key.

### Known issues and limits
- **Supabase was not provisioned**: no Supabase project is reachable from the linked Supabase accounts yet. The app therefore uses SQLite + local media storage with data-layer workspace scoping. When a project exists, the schema in `src/lib/schema.ts` maps 1:1 to Postgres tables and RLS policies can be added.
- Rate limiting is in memory per Worker isolate (best effort, not a global limit).
- Scheduled publishing on Sites needs an external scheduler calling `/api/cron/process`; without it, only publish-now and retry run automatically (via `ctx.waitUntil`).
- Local Node mode (the SQLite fallback) is single-process only and is meant for development and tests, not multi-instance hosting.
- Email change is not available in Phase 1 (shown in Settings).
- Teams/workspace members UI is not built; each workspace has one owner.
- For Facebook/Instagram, the first Page returned by the API is used; there is no Page picker yet.
- The preview hostname changes when the cloud runner restarts. Update `APP_URL` in `.env.local` to the current hostname and restart, otherwise OAuth callbacks, emailed links and signed media URLs point to the old host.
- The demo account in `data/postbridge.db` has a known password. Remove it before any public deployment.
