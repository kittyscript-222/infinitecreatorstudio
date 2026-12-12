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

Open http://localhost:3000. The local sign-in email goes to the private .local/mail file. Keep that file secret. For the owner portal, verify your address on the studio first, run `npm run owner -- your-verified-address` using that address and sign in separately on http://admin.localhost:3000. Ownership is never assigned on first signup.

Read docs/creator-workflows.md for the creator flow, docs/instagram-operations.md for provider setup and docs/commerce.md for payments, fulfillment and worker schedules.

## Production checks

1. Back up the database and test restoration. Apply migrations through 0021 with the schema owner. Give web and worker processes the restricted studio_app connection only. Keep DIRECT_DATABASE_URL in the migration and owner provisioning jobs.
2. Configure separate HTTPS studio and admin hosts, host-only cookies, private signing keys and verified sign-in email. Disable LOCAL_MAILBOX. Restrict access to the admin origin at the edge. Review tenant boundaries and owner access before accepting customers.
3. Run `npm run release:check` in the runtime environment. It prints fixed labels and pass or check results. A nonzero exit indicates missing full-suite settings or a database check failure. Leave unapproved features disabled. The owner portal displays the configuration subset. Neither check contacts providers or certifies compliance.
4. Complete Meta permissions review and staging tests with tester accounts. Verify webhook signatures, consent, owner handoff, time zones, cancellation and deletion. Verify Stripe test events, email suppression, refunds and provider spending limits. Schedule the jobs in docs/commerce.md and the DNS job below. Monitor queue age and provider errors.
5. Before general access, test rate limits, upload scanning, backups, accessibility, private storage, privacy and retention procedures, tenant isolation and sustained load on the deployment infrastructure. Keep external delivery off until approvals and tests are complete.

## Custom storefronts

Set STOREFRONT_CNAME to a dedicated lowercase DNS target such as stores.example.org. Your edge provider must serve TLS for each customer hostname, preserve the original Host, discard client forwarding headers and disable shared caching of storefront HTML. Allow only onboarded domains. The app does not issue certificates.

A workspace owner saves the storefront first, then adds a subdomain in Store. Add the exact CNAME and the random TXT challenge under _ics on that subdomain. Use Check DNS after propagation. Rechecks have a five-minute cooldown. Only a published store with a current verified binding is visible. Purchases and mailing list signups continue on the primary origin.

Run `npm run domains:verify` every 10 minutes. Each invocation selects up to 100 due records with eight concurrent checks. Connected names are due after 23 hours and expire after 48 hours. A confirmed missing or incorrect record disables the mapping. Transient DNS failures allow the previous verification to expire. Pending names stop automatic checks after two weeks. Remove a mapping before changing DNS ownership.

## Inbox history and public replies

With Instagram inbox permissions, a workspace admin or owner can import text from the last 30 days in Instagram settings. Each run reads up to 60 recent conversations with 25 messages each and 10 recent posts with 50 comments each. This is a bounded manual import. Missing or nested pages can leave gaps. A repeat import deduplicates by provider identifiers. Webhooks handle new events. History never queues replies. Imported opt-outs block the thread. Review retention obligations before importing.

Public acknowledgements require INSTAGRAM_INBOX, INSTAGRAM_SEND, INSTAGRAM_AUTOMATIC and INSTAGRAM_PUBLIC_REPLIES set to true plus explicit workspace opt-in in Automations. The only public text is “Thanks. I sent you a private message.” It follows a confirmed automatic private keyword reply. Both messages count toward the turn limit. A paused thread, exhausted limit, unconfirmed delivery or changed rules can suppress the acknowledgement. Inspect unknown deliveries manually. Never blindly retry.

## Local verification scope

The local database benchmark executed 5,000 simulated workspace visits with 25 concurrent clients and 10 drafts per workspace. The measured 95th percentile was about 81 ms for membership, profile and backlog reads combined. It excludes browser rendering, external APIs, uploads and real customer traffic. Browser checks covered a synthetic creator and storefront. Tests used mocked Instagram, DNS and payment providers. No production accounts were connected.
