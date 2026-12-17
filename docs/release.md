# Infinite Creator Studio release guide

## Running the current build

Use Node 24 and npm 11. On Linux x64 run the following in a private workspace.

```sh
npm ci
npm run db:local
npm run db:migrate
npm run check
npm test
npm run build
npm run dev
```

After a production build, run `npm run test:monitor` and `npm run test:editor` with the local database, Chromium and FFmpeg. The editor rehearsal uses a disposable workspace and a simulated Claude response. It drops the response after the server commits a draft, checks the credit balance after recovery and edits the same draft in two browser tabs. Live public checks only use anonymous pages and synthetic media.

Open http://localhost:3000. The local sign-in email goes to the private .local/mail file. Keep that file secret. For the owner portal, verify your address on the studio first, run `npm run owner -- your-verified-address` using that address and sign in separately on http://admin.localhost:3000. Ownership is never assigned on first signup.

Read docs/creator-workflows.md for the creator flow, docs/instagram-operations.md for provider setup and docs/commerce.md for payments, fulfillment and worker schedules.

## Production checks

Follow [the container and recovery runbook](production.md) for production configuration. Original file uploads require ClamAV through a private socket or an [authenticated scanner service](scanner.md).

1. Back up the database and test restoration. Apply every migration in the release (currently through 0040) with the schema owner. Give web and worker processes the restricted studio_app connection only. Keep DIRECT_DATABASE_URL in the migration and owner provisioning jobs.
2. Configure separate HTTPS studio and admin hosts, host-only cookies, private signing keys and verified sign-in email. Disable LOCAL_MAILBOX. Restrict access to the admin origin at the edge. Review tenant boundaries and owner access before accepting customers.
3. Run `npm run release:check` in the runtime environment. It prints fixed labels and pass or check results. A nonzero exit indicates missing full-suite settings or a database check failure. Leave unapproved features disabled. The owner portal displays the configuration subset. Neither check contacts providers or certifies compliance.
4. Complete Meta permissions review and staging tests with tester accounts. Verify webhook signatures, consent, owner handoff, time zones, cancellation and deletion. Verify Stripe test events, email suppression, refunds and provider spending limits. Schedule the jobs in docs/commerce.md and the DNS job below. Monitor queue age and provider errors.
5. Before general access, test rate limits, upload scanning, backups, accessibility, private storage, privacy and retention procedures, tenant isolation and sustained load on the deployment infrastructure. Keep external delivery off until approvals and tests are complete.

## Commercial launch verification

Run `npm run release:check -- --public` from the protected runtime when assessing all hosted features for general access. This adds checks for open registration, a working private scanner, separate live Stripe signing secrets, the configured Stripe catalog and recent successful job runs. It reads Stripe prices, expanded products and webhook routes, plus Resend webhook settings when configured. It never starts workers, opens access, changes billing or sends mail. Use the ordinary check for an isolated rehearsal. A green availability probe verifies the deployed site and can coexist with commercial features that are still disabled.

The job checks use the built-in scheduler history. Verify externally scheduled jobs in their own console. Confirm Meta approval and test with a real account, verify email delivery and confirm that administrator access requires MFA before opening access. The report cannot establish those facts from settings alone.

## Custom storefronts

Set STOREFRONT_CNAME to a dedicated lowercase DNS target such as stores.example.org. Your edge provider must serve TLS for each customer hostname, preserve the original Host, discard client forwarding headers and disable shared caching of storefront HTML. Allow only onboarded domains. The app does not issue certificates.

A workspace owner saves the storefront first, then adds a subdomain in Store. Add the exact CNAME and the random TXT challenge under _ics on that subdomain. Use Check DNS after propagation. Rechecks have a five-minute cooldown. Only a published store with a current verified binding is visible. Purchases and mailing list signups continue on the primary origin.

Run `npm run domains:verify` every 10 minutes. Each invocation selects up to 100 due records with eight concurrent checks. Connected names are due after 23 hours and expire after 48 hours. A confirmed missing or incorrect record disables the mapping. Transient DNS failures allow the previous verification to expire. Pending names stop automatic checks after two weeks. Remove a mapping before changing DNS ownership.

## Inbox history and public replies

With Instagram inbox permissions, a workspace admin or owner can import text from the last 30 days in Instagram settings. Each run reads up to 60 recent conversations with 25 messages each and 10 recent posts with 50 comments each. This is a bounded manual import. Missing or nested pages can leave gaps. A repeat import deduplicates by provider identifiers. Webhooks handle new events. History never queues replies. Imported opt-outs block the thread. Review retention obligations before importing.

Public acknowledgements require INSTAGRAM_INBOX, INSTAGRAM_SEND, INSTAGRAM_AUTOMATIC and INSTAGRAM_PUBLIC_REPLIES set to true plus explicit workspace opt-in in Automations. The only public text is “Thanks. I sent you a private message.” It follows a confirmed automatic private keyword reply. Both messages count toward the turn limit. A paused thread, exhausted limit, unconfirmed delivery or changed rules can suppress the acknowledgement. Inspect unknown deliveries manually. Never blindly retry.

## Scheduled newsletters

Open Email marketing. Save a draft and review its message. Each newsletter requires a separate scheduling approval. Use an IANA time zone such as America/New_York. Ambiguous or nonexistent daylight saving times are rejected. The schedule must be between one minute and 90 days ahead, with more than 24 hours between campaigns.

Scheduling takes a snapshot of up to 5,000 consenting subscribers from the active workspace. The store must be published with signups enabled. Delivery rechecks subscriber status, the store and cancellation. Newly enrolled subscribers wait for the next campaign. Cancelling stops queued messages. An email in transit may still arrive. A campaign expires 24 hours after the planned time. The last 50 campaigns appear in the interface. Delivery counts come from retained jobs, normally 30 days after processing. Provider acceptance cannot confirm inbox placement.

Before enabling real delivery, configure the verified sender and commerce settings in docs/commerce.md, MAILING_ADDRESS and an independent RESEND_WEBHOOK_SECRET. Configure Resend to send email.bounced and email.complained to POST /api/webhooks/resend. Validate signatures and suppression in staging, including early and duplicate events. Check corporate identity, sender authentication, consent language, postal address and unsubscribe compliance with your provider. Only then set CAMPAIGNS_ENABLED=true. Keep the secret and unsubscribe links out of logs. Keep the delivery key stable so earlier unsubscribe links remain usable.

Marketing messages include a visible unsubscribe link and one-click POST headers. Signed feedback is scoped by the sending job, provider identifier and address. Suppression changes the subscriber status in that workspace. Unmatched early feedback stores a hashed address and provider reference for up to one day plus the retention job interval. Run retention regularly. For linked Kit subscribers, an active matching record is required before marketing delivery. Recognized Kit opt-outs stop the send and update the local contact. Unavailable or ambiguous records defer delivery up to the retry limit. Sync does not import a historical Kit list. Reconcile contacts before sharing audiences between providers.

## Running background jobs

Run the scheduler as a separate long-lived Node 24 service from the project root with the locked dependencies installed, including tsx. Use the same restricted runtime database and provider configuration as the web service. Omit DIRECT_DATABASE_URL from both services. Set STUDIO_WORKERS to a comma-separated allowlist of approved tasks only. The scheduler refuses an empty or unknown list.

| Task      | Frequency  | Purpose                                                                                     |
| --------- | ---------- | ------------------------------------------------------------------------------------------- |
| agents    | 15 seconds | Handle authorized inbox jobs                                                                |
| mail      | 1 minute   | Dispatch up to 100 due emails, prioritizing transactional and welcome jobs over newsletters |
| publish   | 1 minute   | Process approved Instagram releases                                                         |
| audience  | 5 minutes  | Sync Kit consent changes                                                                    |
| domains   | 10 minutes | Recheck due DNS records                                                                     |
| insights  | 15 minutes | Process daily Instagram insights                                                            |
| refresh   | 1 hour     | Renew Instagram credentials                                                                 |
| handoff   | 1 hour     | Flag quiet conversations for review                                                         |
| retention | 1 day      | Delete expired records after retention policy approval                                      |

On Vercel, set a separate random `CRON_SECRET` of at least 32 characters per project in its Production environment. The scheduler calls `/api/cron/insights` every five minutes. With `INSTAGRAM_INSIGHTS=true` and Meta configured, the same database lease used by the worker limits successful runs to once per 15 minutes. A run checks up to 100 due accounts. A completed import or a permissions error is eligible again after 24 hours. Interrupted attempts retry after ten minutes, transient and storage failures after one hour, and rate limits after six hours. An account with media access alone may return posts without Insights. These stay unranked until the missing measurements are available. Owners and admins can fill missing counts in Analytics using Complete metrics. A later full sync replaces manual measurements for that media ID. A trigger on post_results retains up to 30 prior readings with different counts and increments the revision on each write. Both the post and its history follow existing account deletion rules. Apply migration 0035 before deployment. Verify a filtered report on a test account using Download CSV and Print / Save PDF. Reports include the current values across all pages in the filter, excluding incomplete posts. It stops starting new imports after 70 seconds. Verify successful sync in Analytics and check Background jobs for failures. The worker and the dashboard share the five-minute limit per account. Leave the insights task out of `STUDIO_WORKERS` on these deployments.

Use `npm run worker` for continuous operation. Use `npm run worker -- --once` for one pass through the selected due tasks. Do not also run an independent cron for those tasks. Each job holds a database lease for up to 20 minutes and has an 18-minute process timeout. A crashed worker becomes eligible after its lease expires and the next scheduled time arrives. Failed runs retry with bounded delays. Stop gracefully with SIGTERM and allow child tasks to finish. Inspect Background jobs in the owner portal for stale or failed runs. A successful process can include a disabled provider or an empty queue. Check actual delivery in staging and monitor provider limits, job age and failure rates independently.

## Local verification scope

The local database benchmark executed 5,000 simulated workspace visits with 25 concurrent clients and 10 drafts per workspace. The measured 95th percentile was about 81 ms for membership, profile and backlog reads combined. It excludes browser rendering, external APIs, uploads and real customer traffic. Browser checks covered a synthetic creator and storefront. Tests used mocked Instagram, DNS and payment providers. No production accounts were connected.

The local webhook benchmark sent 550 signed requests in ten batches. All 500 unique messages were recorded for 25 synthetic contacts. Fifty duplicates were ignored. The 95th percentile handler duration was approximately 55 ms. This exercised the handler and database directly on the same machine.

## Public editor release

The homepage links to `/editor`. Visitors can edit locally without a workspace. Leave hosted access in invitation mode unless registration, service budgets, and identity and retention controls have been reviewed. Guest project saves belong to the browser profile and are distinct from signed-in saves. Local captions require an installed audio model. Repeated-phrase detection also works with pasted or imported transcripts.

Run the **Public editor verification** workflow after promotion. It opens each deployment in a new anonymous browser, blocks off-site and non-GET requests, produces a local test clip and verifies the HD export with ffprobe. It does not submit forms. The recurring availability job tests the public editor and privacy endpoints as well as the studio and login.

## Operator privacy queue

Migration 0028 adds the operator-only `public.studio_privacy_requests` table. Website submissions are deduplicated by address and request category. The web role may submit through a dedicated function and cannot list, edit or delete requests. The form sends no automatic email. Check the queue daily on each project using the restricted-access Supabase SQL Editor. Keep the rows private.

```sql
select id, requested_at, purpose, email
from public.studio_privacy_requests
order by requested_at;
```

Use a verified business channel to establish ownership before disclosing or changing anything. The request alone proves no identity. For waitlist removal, verify the address before removing the matching entry. For workspace requests, check shared content and membership, connected providers, billing and any applicable retention requirements before taking action. Device copies are under the visitor’s control. After responding, remove the resolved request by ID when retention permits. Never export this list to a public issue, workflow log or chat. Review the public notices with the operator as the service and providers change.

### Before opening registration

- Run **Extended launch rehearsal** from GitHub Actions for an isolated 4K export and a 64-session load test. These use synthetic data and local PostgreSQL. Check latency against your hosting targets separately.
- Protect the admin hostname with MFA before routing it. Confirm the verified owner is allowed to sign in. The first owner grant revokes existing sessions. Retrying the same grant preserves sessions and audit history. Verify the owner host and ensure the public studio still returns 404 for /ops.
- Inspect **Public launch checks** in the owner portal. This runs the same report as the full command above. The full report includes private scanning. A Vercel deployment with original uploads disabled cannot certify private file storage. Keep those features disabled until a protected worker is available.
- Confirm webhook subscriptions at /api/webhooks/stripe, /api/webhooks/stripe-connect and /api/webhooks/resend. Checks inspect up to 100 entries per provider. If a restricted key cannot list endpoints, check the provider console. Keep the least privileged key in the web runtime. Validate actual signed deliveries separately, including billing mode, connected-account scope, API versions, bounces and complaints.
- Keep the invite list active during rehearsals. Verify all three products and monthly prices, subscription cancellation, account isolation and rollback before public enrollment. To close registration again, restore the exact invite list and invite mode together on a new deployment. This also limits existing sessions.
