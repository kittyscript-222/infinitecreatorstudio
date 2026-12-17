# Deploy Reel Studio on Vercel and Supabase

Use Vercel for Next.js and a dedicated Supabase project for PostgreSQL. Studio uses its own Auth.js sessions and tenant policies. You do not need Supabase Auth, Storage or API keys. Use separate projects and credentials for staging and production. Start with staging.

This configuration supports local video editing, device saves, browser rendering, workspace scripts and optional AI. Vercel functions cannot mount the private scanner socket. Original images, product PDFs and publication videos require the [authenticated scanner service](scanner.md). Invited workspaces can save rendered backgrounds as described below. Downloads, local footage, music and SRT imports still work. The optional AI endpoints accept bounded frame samples or audio after an explicit action. Leave scheduled delivery and publishing disabled unless a separate worker is deployed following [the production guide](production.md).

## Project selection

Use separate Vercel projects with system variables enabled. Both main branches use the Production scope. Set APP_URL to https://infinitecreatorstudio-staging.vercel.app for infinitecreatorstudio-staging and https://www.infinitecreatorstudio.io for infinitecreatorstudio. Scope secrets to trusted deployments only. The build and database pool check the session username against the deployment environment.

| Vercel environment                                    | Supabase API URL                         | Session pooler username           |
| ----------------------------------------------------- | ---------------------------------------- | --------------------------------- |
| infinitecreatorstudio-staging main or trusted preview | https://wkuxjkcsiymolquqlwvx.supabase.co | `studio_app.wkuxjkcsiymolquqlwvx` |
| infinitecreatorstudio main                            | https://rqpjxbajjkpjxyruoska.supabase.co | `studio_app.rqpjxbajjkpjxyruoska` |

Use the PostgreSQL session URI from Connect for DATABASE_URL. The HTTPS URLs identify the projects only. For a local preflight, run `VERCEL_ENV=preview npm run vercel:check` with staging settings. Check the project manually before running owner commands below since they bypass Vercel checks.

## 1. Prepare the database

1. Create a **new dedicated** Supabase project near your Vercel functions. Disable the Data API and enable SSL enforcement. Keep other applications out of this database. Studio uses the public schema and changes its permissions. Never run the bootstrap on a shared project.
2. From a trusted admin environment use Node 24, install the locked dependencies with `npm ci` and set `DIRECT_DATABASE_URL` to the project's PostgreSQL owner connection with certificate verification. Use the direct endpoint or session pooler on port 5432. Avoid the transaction pooler for migrations. Use the same owner for every migration. Keep this credential out of Vercel and source control.
3. Run the following commands in a clean checkout without a local development environment file. The password prompt is for a new random runtime password. Store it in your secret manager.

```sh
psql "$DIRECT_DATABASE_URL" -X -v ON_ERROR_STOP=1 -f scripts/supabase-bootstrap.sql
psql "$DIRECT_DATABASE_URL" -X -c '\password studio_app'
npm run db:migrate
```

The bootstrap runs once and refuses existing tables or an existing studio_app role. It removes schema access for Supabase API roles. If it fails, investigate the project and permissions before proceeding. For subsequent releases back up the database and run only the migration command, once per release. The current last migration is 0028. The migration runner requires an explicit owner URL, acquires a session lock and compares the recorded timestamps and checksums to the local migration journal. If another migration is active, allow it to finish before retrying. For a history mismatch, compare the deployment artifact with the original migration files. Do not edit production checksums to force a release.

## 2. Configure Vercel

Import the updated repository as a Next.js project with Node 24. Use the build command defined in vercel.json. It runs `npm run vercel:check` before building. The check reads injected settings, prints fixed labels only and stops the build if configuration is incomplete. It checks the documented Supabase session pooler format. On Vercel it connects to the session pooler and checks the runtime role and permissions. Sign-in still requires a browser test. Keep secrets out of untrusted previews. Use the regular Git or CLI production deployment flow after setting the environment variables. Do not include production secrets in preview deployments. Assign both domains to the same deployment and configure DNS as shown by Vercel. The apex redirects to www. Keep the www origin in APP_URL and Google OAuth settings to avoid losing callback cookies. Review existing records and redirects before changing traffic. Protect admin access with an MFA gate.

| infinitecreatorstudio main variable                      | Value                                                                                                                                                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APP_URL                                                  | `https://www.infinitecreatorstudio.io` without a trailing slash                                                                                                                           |
| ADMIN_HOST                                               | `admin.infinitecreatorstudio.io` without a scheme                                                                                                                                         |
| DATABASE_URL                                             | Supabase session pooler URI on port 5432 with username `studio_app.<project-ref>`, the URL-encoded runtime password and `sslmode=verify-full`. Use the pooler hostname shown by Supabase. |
| AUTH_SECRET                                              | A unique random secret, generated privately with `openssl rand -hex 32`                                                                                                                   |
| LOCAL_MAILBOX                                            | `false`                                                                                                                                                                                   |
| STUDIO_ACCESS                                            | `invite` during the private beta                                                                                                                                                          |
| STUDIO_INVITE_EMAILS                                     | Comma-separated exact addresses of the owner and testers, stored as a private environment variable                                                                                        |
| STORED_UPLOADS                                           | `canvas` for invited workspace backgrounds or `disabled` to block file storage. Use `remote` only with [scanner settings](scanner.md)                                                     |
| RESEND_API_KEY, EMAIL_FROM, EMAIL_DOMAIN_VERIFIED        | Resend secret, sender on a verified domain and `true` after verification                                                                                                                  |
| ANTHROPIC_API_KEY, REEL_SCENE_MATCHING, REEL_SCENE_MODEL | Enable scene editing with a server-only Anthropic key and REEL_SCENE_MATCHING=true. The default model is claude-sonnet-4-6.                                                               |
| OPENAI_API_KEY, REEL_TRANSCRIPTION                       | Separate optional audio transcription only. Leave unset for on-device captions, pasted transcripts and subtitle imports.                                                                  |

For Google verification without email delivery, omit the Resend variables and set AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET with a Web application client for each environment. Register `https://infinitecreatorstudio-staging.vercel.app/api/auth/callback/google` for staging and `https://www.infinitecreatorstudio.io/api/auth/callback/google` for production. Add the invited account as a test user when the Google consent screen is in Testing. Use a verified Google address on the invitation list. The build checks the first 16 hexadecimal characters of the SHA-256 hash of the public client ID against the domain in `lib/auth/google-deployment.ts`. Update the matching fingerprint when replacing a client ID. Rotating only the secret leaves the fingerprint unchanged. Register the admin callback separately only after protecting the admin domain.

Leave DIRECT_DATABASE_URL unset on the web service. Keep Vercel system environment variables enabled so VERCEL=1 selects a three-connection pool per instance. Monitor database limits as instance counts grow. Configure the function region close to the pooler. Set up rate limits, backup retention, alerts and log redaction before inviting users. Avoid logging sign-in links, tokens and request bodies.

### Username and password

Use `/login?request=1` to set credentials for an invited address or reset them. With Resend enabled, a one-time link expires after 15 minutes. Without email delivery, start here and continue with Google to verify your identity within 10 minutes. Saving credentials revokes sessions on both hosts. Sign in again with your username or email and password. Existing Google sign-in remains available. The owner portal still requires a platform owner.

### Access to the beta

In invitation mode, sign-in requests, session creation and existing sessions are checked against the list. Include the owner before activation. The list does not grant administrator privileges or workspace memberships and sends no mail. Malformed settings block sign-in. Removing an address blocks the next server-side session check after redeployment. For permanent suspension use the owner portal, which revokes sessions. A local project may remain in the user's browser.

For public registration, deliberately set `STUDIO_ACCESS=open` and clear `STUDIO_INVITE_EMAILS` together. Hosted deployments reject an omitted registration mode. Keep staging invite-only. For commercial launch set BILLING_REQUIRED=true with enabled live Stripe credentials, the subscription signing secret and three distinct monthly price IDs.

## 3. Verify before launch

- On the studio host, expect HTTP 204 for both `/api/health/live` and `/api/health/ready`. Readiness checks the runtime role, tenant policies, migration markers, host configuration, login settings and upload policy. It cannot verify actual email delivery. An unconfigured deployment URL may return 421 because the host is restricted.
- Test sign-in with the invited Google account on the studio host. A successful Google login records the verification timestamp only when the verified address and linked Google identity match. Existing accounts with an empty timestamp must sign in again before owner setup. In the protected admin environment run `npm run owner -- owner@example.com` with the actual verified address. This revokes the account's current sessions. Sign in again on the admin host and verify that a non-owner cannot enter.
- Create a reel, drop clips, preview, save on device, reload, reopen and export. Check an independent workspace for isolation. Verify that stored uploads are unavailable. Test each enabled AI feature with non-sensitive material.
- For rollback, restore the previous Vercel deployment only if its schema is compatible. Keep database backups separate. Rehearse recovery before accepting live data.

The Vercel build and readiness endpoint use the same database permissions query. It checks the runtime role and tenant isolation, verifies that the two public forms can submit through their functions, and rejects direct table or column access to waitlist and privacy records. If the preflight fails, compare the migration history and role grants with the rehearsal before redeploying.

## 4. Monitor availability

After DNS and TLS are active, run `APP_URL=https://www.infinitecreatorstudio.io npm run site:check`. Confirm the two 204 responses, login security headers, changing login nonces, and 404 for the owner route on the studio host. Client redirects and timeouts fail the check. No sign-in credentials are used. A protected preview may need separate internal monitoring.

The Studio availability workflow checks the production homepage, login security, health and owner isolation by default in the original GitHub repository. Set the repository variable `STUDIO_MONITOR_ORIGIN` to override the HTTPS origin or enable monitoring in a fork. Run it manually once and confirm failure notifications reach the operator. Select **Check the staging deployment** for a separate staging run in the original repository. Its nominal interval is 15 minutes. GitHub may delay scheduled jobs. Monitor database backups, delivery failures and service-provider quotas separately.

Run **Public editor verification** from GitHub Actions on main after both aliases serve the release. Each job uses a fresh browser and synthetic media, blocks off-site requests and permits only GET requests. It checks HD export and re-download, conflicting saves across tabs, slide export and project restore, script rehearsal and subtitle compatibility. The scheduled availability check probes all three routes independently.

## Workspace image storage

With `STUDIO_ACCESS=invite` and `STORED_UPLOADS=canvas`, members can preview a photo and explicitly save its visible crop. The browser draws a fixed 1080 × 1350 canvas. The application sends exactly 4,374,000 RGB bytes plus the chosen name and folder in request headers. Keep request bodies and custom headers out of logs. A same-origin authenticated route verifies workspace membership, size, metadata and rate limits. It passes fixed dimensions and three channels directly to the WebP encoder. It never passes the supplied buffer to a file decoder. Only the generated WebP, capped at 1.5 MB, is stored. The limit is 100 images per workspace. Downloads require workspace membership and disable caching.

Verify in an invited workspace using a test photo. Choose a crop, save it, refresh photos in an open carousel, export the PNGs and confirm the framing. Removing a background clears approvals and scheduled slots on affected drafts. Set `STORED_UPLOADS=disabled` and redeploy to suspend new saves while preserving existing drafts. Switch to disabled or a verified remote scanner before opening registration. The public carousel tool stays local in either mode. PDF and video publishing still require the private scanner deployment.

## Local verification

With the local database running and migrated, build with `npm run build`, then run `npm run test:monitor` and `npm run test:editor`. The monitor test uses OpenSSL to create a temporary local certificate, then checks that a simulated 503 causes an alert. The editor test requires Chromium, FFmpeg and FFprobe. Set `CHROME_BIN` if Chromium is outside /usr/bin/chromium. Both tests create isolated local servers with synthetic configuration. The editor test creates disposable accounts and uses the production session adapter without sending emails.

The editor test exports a two-second WebM clip at HD and double resolution in all four layouts, including landscape and portrait 4K. It also renders widescreen HD and 4K MP4. FFprobe checks dimensions, duration and both codecs. FFmpeg samples the selected shot, framing, caption overlay and 440 Hz tone. Run `EDITOR_STRESS=1 npm run test:editor` separately for a one-minute 2160 × 3840 MP4. This uses synthetic 1080 × 1920 moving footage, decodes the entire export and checks 1800 frames and the audio and video track durations. Test real footage on target devices separately.

The AAC fallback uses @mediabunny/aac-encoder (MPL-2.0) with the unmodified FFmpeg AAC encoder (LGPL-2.1 or later). The static worker at `/api/aac-worker` includes both license notices and source links. Review those links on package upgrades. Only the worker response allows WebAssembly compilation.

Run `npm run db:rehearse-supabase` on Linux x64 as an unprivileged user. It starts a temporary PostgreSQL cluster on a private socket, simulates API grants, checks the fresh database guard, applies all migrations and verifies runtime and anonymous access. It never connects to a hosted project. This rehearsal cannot verify managed Supabase permissions or pooler behavior.

### Large local exports

On browsers with a native save picker, **Save directly to disk** lets the creator choose a destination for a finished HD or 4K video. The worker sends positioned writes in 2 MiB chunks and waits for acknowledgement. Closing the destination commits the export. Canceling before commit aborts the write. A newly created empty file may remain. Choose a new filename and keep the tab open. Ordinary downloads and previews still use memory. Decoding, canvas processing and audio still require device resources.

Run `EDITOR_STRESS=1 npm run test:editor` after the production build with local PostgreSQL, Chromium and FFmpeg available. The test replaces the OS picker with a file in isolated browser storage, then checks the rendered 60-second portrait MP4 with FFprobe. Run `npm run stress -- --extended` to exercise 64 local test workspaces. These tests make no requests to real creator accounts or AI providers.

### Scheduled delivery

Apply migration 0036 before deploying. The production cron calls `/api/cron/delivery` each minute with the Vercel cron secret. It shares database leases with the private scheduler. Email uses the existing transactional settings. Instagram release jobs require publishing configuration and the existing per-post approval. Replies require automatic delivery configuration and the workspace reply rules. No flag turns on simply by deploying. Monitor **Automations → Delivery status** and check individual outcomes. A heartbeat confirms a scheduler check only. Long-running media work and other private jobs still require separate capacity.

The same delivery cron checks storefront domain records when `STOREFRONT_CNAME` is valid, synchronizes opted-in Kit subscribers when Kit sync is configured, refreshes eligible direct Instagram tokens and flags quiet automated conversations for human review. Unified Login requires reconnection when access expires. Retention deletion stays on the private scheduler.

### Public launch verification

On the configured admin host, sign in as the platform owner and open **Customers → Public launch checks → Run read-only checks**. The equivalent command on a configured private host is `npm run release:check -- --public`. The checks do not activate integrations, send messages or create charges.

- Configure a separate Meta app for production if staging still needs its webhook. Register `https://www.infinitecreatorstudio.io/api/instagram/callback` and `https://www.infinitecreatorstudio.io/api/webhooks/instagram`. Verify app review and the permissions for each enabled feature in Meta. Test a connected account separately.
- Check the three distinct live Stripe monthly price IDs for Studio, Pro and Elite Agency. Verify the platform and Connect signing secrets independently and rehearse checkout and cancellation in test mode. Keep access invite-only until webhook deliveries, media capacity and job health have been verified.

### Saving multiple reels locally

In Reel picks, browsers with a directory picker can export checked clips to a new subfolder. Save this batch uses the visible selection. Save all included picks also includes checked clips in other batches and any checked picks without previews. Review each batch before choosing that option. The editor encodes one HD reel at a time. It writes the selected video format and a separate SRT file when timed words are available.

Keep the tab open and the device awake. Stop preserves completed files. Resume uses the original selection, trims and format in that tab. Reloading, navigating away or replacing the recording ends the queue. Individual HD downloads remain available without folder access. This workflow uses local device capacity and does not provide unattended cloud rendering.

Run `CHROME_BIN=/usr/bin/chromium npm run test:editor -- --guest-only` after a build with local PostgreSQL and FFmpeg to exercise the editor. The test substitutes an isolated browser directory for the OS picker and verifies the rendered video dimensions and duration.
