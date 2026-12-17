# Infinite Creator Studio

Independent creator studio build. See the [creator walkthrough and integration details](docs/creator-workflows.md). No Base44 runtime is required. The original feature map below describes the destination. See [30 decisions](docs/decisions.md), [architecture](docs/architecture.md) and [data model](docs/data-model.md).

## Public creator tools

[Reel Studio](https://www.infinitecreatorstudio.io/editor), [Carousel Studio](https://www.infinitecreatorstudio.io/carousel) and the [Teleprompter](https://www.infinitecreatorstudio.io/prompter) process guest projects in the browser. They work without signing in. The hosted workspace has separate access controls.

## Private staging

Follow [Private staging on your own server](docs/staging.md) to run the web service, worker, gateway and isolated database on Linux. The private stack starts without provider credentials.

## Production packaging

For a browser-based editing deployment, see [Vercel and Supabase setup](docs/vercel-supabase.md).

Use [Production deployment and recovery](docs/production.md) for the non-root Docker image, worker service, scanner and restoration checks. Apply all release migrations through 0040. See the [launch checklist](docs/release.md#before-opening-registration) for the full commercial check. The historical entries below describe earlier builds.

## Local development

Use Node 24, npm 11 and Linux x64 for the included PostgreSQL 16 helper. Run as a regular user from the repository root.

```sh
npm ci
npm run db:local
npm run db:migrate
npm run dev
```

Use localhost port 3000 for the studio and admin.localhost port 3000 for the owner portal. The database helper creates a private ignored .env and .local directory, starts loopback-only PostgreSQL on port 55432, and provisions studio_app. Rerun db:local on restart. The generated development configuration writes only the latest password setup link to the private .local/mail file. Treat it like a password. Open it locally on the same machine. Never expose that mailbox or use this mode on a shared deployment. The link expires after 15 minutes. Production builds do not use this mailbox.

For external PostgreSQL, supply a private .env with DATABASE_URL for a restricted studio_app login, DIRECT_DATABASE_URL for the schema owner, AUTH_SECRET, APP_URL, ADMIN_HOST (host only), EMAIL_FROM and RESEND_API_KEY. Precreate studio_app without ownership or BYPASSRLS and run db:migrate. For optional Google sign-in set both AUTH_GOOGLE variables and register the callback at /api/auth/callback/google on each enabled origin. Leave AUTH_URL unset so the two hosts remain distinct. The example includes reserved fields for later phases.

Set up a password with a verified email or sign in with Google on the creator host before granting ownership. In a private provisioning job run `npm run owner -- verified-email-address` with the actual verified address. The command refuses a different second owner and revokes old sessions. Sign in separately at the admin host. Never grant owner on the basis of being the first registration. See the required production gates in the architecture document.

## Validation

```sh
npm run check
npm test
npm run capacity
npm run capacity:webhooks
npm run build
npm run stress
```

Use `npm run test:security` for security and concurrency regressions. The full test command includes these checks in CI. The test runner requires the local helper’s database configuration and rejects unmocked global fetch calls. Use the generated local database for tests. Optional npm run seed adds two example workspaces. Run npm run format before a PR. Use npx drizzle-kit generate for schema changes and add explicit SQL policies before granting runtime access.

## 21. Independent build record

### Scheduled campaigns and job monitoring

Apply migrations through 0024. [Release guide](docs/release.md) covers opt-in email campaigns, provider feedback, managed jobs and staging checks. Use the Audience page for newsletter drafts. The owner portal shows job status. All provider integrations remain off by default.

### 2026-12-12 · Storefront domains and Instagram history

Apply migrations through 0021. The [release guide](docs/release.md) covers verified storefront subdomains, manual inbox imports, opt-in public acknowledgements and the owner configuration checklist. Run `npm run release:check` in the destination environment. Local development intentionally fails production checks.

### 2026-12-12 · Commerce, automation and reel delivery

Apply migrations through 0019. [Commerce and automation operations](docs/commerce.md) describes storefronts, billing, consent, signed fulfillment, affiliate reporting, Instagram agent jobs and reel delivery. Outbound integrations default to off. The application uses a first-party workspace and PostgreSQL schema. Provider calls in automated tests use local fixtures. Live activation requires the staging checks in the guide.

### 2026-12-12 · Instagram operations

Migrate through 0013. [Instagram operations](docs/instagram-operations.md) covers the practice inbox, offer rules, pipeline, consent records, account renewal, insights, deletion callback and approved carousel publishing. Provider calls were tested with mocks. Live delivery defaults to off. The older phase notes below capture the state at each milestone.

### 2026-12-12 · Creator studio

Added onboarding, brand design, offers, private media, assisted research, drafts, revision history, workspace examples, credits, carousel ZIP export and browser reel editing. Planner, manually logged performance and basic Instagram Login with caption import are included. Migrations 0002 through 0008 are required. Review [the operator notes](docs/creator-workflows.md) before enabling providers. Provider tests use mocks. Automatic publishing, messaging, payments and deployment remain outstanding.

### 2026-12-12 · Phase 0

Next.js 15, React 19, TypeScript, Tailwind, PostgreSQL 16, Drizzle and Auth.js. Public /, /login and /api/auth endpoints. Creator /overview and /team with empty-state metrics, membership switching, invitations and logout. Separate /ops admin host with customer search, pages of 25, suspension, restoration and audited reads. No external email, social, AI or payment providers were exercised locally. Onboarding, content creation, automated sales, publishing and real metrics are later phases. Inactive navigation identifies the planned modules. The brief requires review before Phase 1.

## Original planning reference

The API numbers, scopes and review estimates below came from the supplied brief. Verify them against current provider documentation before integration. Per-user login is supported. Budget time for app review, token lifecycle, per-account quotas and webhook routing.

## 1. Product map

**One sentence:** a creator studio where a solo creator (coach, hypnotherapist, consultant) researches what is working, writes on-brand short-form content, publishes it to their own Instagram and TikTok, answers DMs and comments with a trained sales agent, captures emails, and sells digital products from their own storefront — from one login.

### Three pillars (use these exact names in the UI)

| Pillar    | Job                                              | Surfaces                                                         |
| --------- | ------------------------------------------------ | ---------------------------------------------------------------- |
| **Grow**  | Reach strangers, get saved and shared            | Trends, idea bank, carousels, reels, comment replier             |
| **Brand** | Deepen trust, sound unmistakably like one person | Brand profile, voice samples, design system, story bank          |
| **Sell**  | Move warm people to the offer                    | DM sales agent, lead pipeline, email capture, storefront, orders |

### Modules

1. **Brand trainer** — niche, audience (name, situation, pain, what they tried, desire, their words, objections, stage), story bank (origin, moments, details, named stories), offer, voice samples, design system (colors, type pairing, layout rules, as editable plain text), background photo library.
2. **Trend radar** — live trend research with web context; each trend scored 1–100, tagged grow/brand/sell, with 3 example hooks.
3. **Idea bank** — ideas generated from a trend or from the creator's own winners; each has hook, 3 hook variants, angle, format, job, why it works, 4–6 beat outline, CTA.
4. **Carousel studio** — 6–10 slides, editorial layouts, image bank or solid-color backgrounds, optional closing "who am I" slide, export to PNG at 1080×1350, virality score with per-dimension breakdown and fixes.
5. **Reel studio** — timed beat script (0–3s hook, setup, mechanism, proof/objection, close), on-screen caption styling, optional rendered video.
6. **Publisher** — schedule and publish carousels/reels to the connected Instagram account; TikTok via its Content Posting API.
7. **DM sales agent** — per-account agent with one of five goals (book a call, sell an offer, join the list, research, keep talking), reply hours, turn cap, objection library, lead stage tracking, human handoff.
8. **Comment replier** — answers comments on recent posts, sends a DM when a comment matches a keyword.
9. **Follow-up** — one nudge after N hours when a lead goes quiet.
10. **Performance** — manual or API metrics per post, winner analysis, "ideas from your winners".
11. **Audience** — email subscribers, opt-in widget, welcome sequence, provider sync (Kit / Klaviyo / Mailchimp).
12. **Storefront** — per-creator hosted store at `/s/{handle}`, digital products, Stripe Connect checkout, tokenized downloads, branded receipt email, custom domain.
13. **Billing** — subscription tiers plus an append-only credit ledger for AI usage.
14. **Ops console** — separate admin host: users, members, deletions, failures, support handoffs, analytics, accounting.

---

## 2. The Instagram question, answered before any code

Read this twice. It decides the architecture.

**Yes, per-user Instagram login is a normal, supported architecture.** Thousands of products do it. It is not the hard part. The hard part is Meta's rules, and no framework can engineer them away. Plan for these facts:

1. **Only Business or Creator accounts work.** Personal accounts cannot be connected. Onboarding must tell the user to convert, with a link to Instagram's own switch screen.
2. **Each creator authorizes your app with their own Instagram login.** You store one token set per Instagram account, tied to one workspace. A creator may connect more than one account; each is a separate row.
3. **The login screen belongs to Meta.** If the person is already signed into Instagram in that browser, Meta reuses that session. That is exactly the freeze/auto-login behaviour you have already seen. Mitigations, all of which you must implement:
   - Always open the authorization URL in a **fresh top-level tab**, never in an iframe, never in a modal, never after an `await` (popup blockers).
   - Show a pre-flight screen: "You will sign in to Instagram. If it shows the wrong account, tap _Switch accounts_ inside Instagram first, then come back."
   - Send `state` (random, stored in a signed httpOnly cookie, single use) and verify it on the callback. Never accept a callback without it.
   - Support `force_reauth` only when the user explicitly asks to connect a different account, never to paper over an error.
   - Provide a real **Disconnect** that deletes the stored token server-side, marks the account disconnected, and clears local state. Do not rely on Meta's logout.
   - Never let two accounts share a browser session in one flow. One connect attempt at a time, per workspace, enforced by a lock row.
4. **Tokens are short-lived.** Exchange the code for a short-lived token (about 1 hour), then exchange that for a long-lived token (about 60 days). Refresh with `grant_type=ig_refresh_token` on a daily job once a token is older than 24 hours and before expiry. Store `expires_at`, warn the user 7 days out, and mark the account `expired` rather than silently failing.
5. **Webhooks are per app, not per user.** You subscribe once to the `instagram` object and route each event to the right workspace by `entry[].id` (the IG user id). Verify `X-Hub-Signature-256` with the app secret on every request. Answer 200 in under 5 seconds and enqueue; never do AI work inside the webhook.
6. **Rate limits are per account.** Assume about 200 Graph calls per account per hour. Use a per-account token bucket in Redis, back off on 429/`OAuthException` code 4/17/32/613, and never retry a write blindly.
7. **DMs only exist inside a window.** You can reply within 24 hours of the person's last message. You cannot cold-DM. Your comment-to-DM flow must be the entry point (a public reply plus a private reply, or a keyword trigger).
8. **Publishing needs a public image URL.** Upload the rendered slide to object storage, hand Meta the public URL, create a container, poll until `FINISHED`, then publish. Carousels take up to 10 children. Respect the 50-posts-per-24h cap.
9. **App review gates everything.** Each scope needs a screencast and a stated use case; the app needs business verification; advanced access is required for messaging and publishing at scale. Build the whole product behind a per-workspace `instagram_status` flag so the app is fully usable with a single approved test account during review.
10. **A data deletion callback is mandatory.** `POST /api/meta/data-deletion` verifies the signed request, deletes the workspace's Instagram data, and returns a confirmation code and status URL.

**Conclusion to put in the README:** the per-user login is fine; the cost is Meta app review, token lifecycle, per-account rate limiting and webhook routing. Budget two weeks of calendar time for review alone.

---

---
