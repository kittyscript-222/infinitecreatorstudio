# Commerce and automation operator guide

This build uses the studio's PostgreSQL database, Next.js server actions and explicit worker commands. Apply migrations through 0043 in order. The default environment keeps payment sessions, email delivery, Kit and Instagram sending disabled. Automated checks use local data and simulated provider responses. No real payout, delivery or provider certification is implied.

## Review without credentials

1. Create a paid offer in Offers. Its name, description and price will be public if you list it. Keep internal selling instructions in the dedicated field.
2. Open Store. Choose a handle, page copy and one of the three themes. The preview updates as you type. Attach a PDF under 750,000 bytes, select Publish and save. Check the signed-out page at /s/your-handle. Unlisting removes the offer from future checkouts. Editing a PDF preserves the previous version for existing orders.
3. In Store, configure the three optional welcome letters and enable confirmed signups. Until the email configuration is complete the public page shows signups as closed. Manual consent records are managed in Audience.
4. For a reel, adjust the four caption start times and save. Open Teleprompter to rehearse. Choose speed, font size and mirror mode. In the editor choose a local take and start time, adjust horizontal framing and optionally add punch-ins. Download WebM or MP4 on supported browsers. Verify actual audio, timing, crop and text before posting.
5. For affiliate reporting sign in on the separate owner host. Create a lowercase partner code and copy the link. Visitors can accept or decline attribution. They can clear it from the home page. Only record a paid commission after separately settling it. The application never transfers payouts.

## Affiliate program

Members can apply in [Billing](/billing#affiliates) using a verified Studio email. One code is allowed per email. In the owner portal open **Affiliate program** at `/ops?affiliates=0`. Review applications, or create an approved link directly. Confirm who owns the contact address before sharing. No automatic invitation is sent. Tell affiliates to disclose their commission alongside the link.

- A visitor follows `/?aff=code` and accepts a 30-day cookie. The most recently accepted active link is used at checkout. A visitor can clear it from the homepage. Clearing it does not change existing subscriptions. Visits count once per code, browser cookie and database day. The directory shows the last 30 days. Clicks expire after 90 days.
- Eligible paid plan invoices, renewals and credit packs earn 20% of the paid amount, rounded to the nearest minor unit per invoice. Free trials, creator storefront orders and matching owner or billing emails earn nothing. Pausing disables attribution for new sales and renewals until resumed. Already earned commissions remain in the ledger.
- Open **View sales** and select **Check Stripe** before paying. Checks run on demand and again when recording an external payment. Configure read access for invoices, PaymentIntents and charges. A single captured charge must cover the invoice. Review split payments and mismatches manually. A partial refund reduces the commission. A dispute blocks settlement.
- Pay separately and record the transfer reference against each paid invoice. Never enter bank details. Recheck paid invoices after refund or dispute notices. **Needs review** shows disputes and overpayments for external reconciliation. Use **Void commission** with a reason for an ineligible pending sale. A void is final. There are no automatic transfers, deductions or recovery of funds.

## Stripe staging

Use an isolated HTTPS test deployment with APP_URL fixed to the public origin. Set STRIPE_ENABLED, a test STRIPE_SECRET_KEY, distinct STRIPE_WEBHOOK_SECRET and STRIPE_CONNECT_WEBHOOK_SECRET, and configure the webhook API version matching the installed Stripe SDK. Do not reuse signing secrets across endpoints. Ensure both webhook endpoints receive raw bytes. Do not log payloads or secret links.

- On /api/webhooks/stripe-connect subscribe to account.updated, checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded and charge.dispute.created from connected accounts. Owners start Express onboarding from Store. Charges and payouts must both be enabled. PLATFORM_FEE_BPS defaults to zero. Only set it after reviewing merchant terms. Checkout uses direct charges. File access requires a verified paid session matching the stored workspace, order, account, session, amount and currency. The return page grants nothing. A refund or dispute revokes unconsumed access. The receipt opens a page where an explicit click consumes one download atomically. Downloads expire seven days after payment.
- On /api/webhooks/stripe subscribe to subscription creation, updates and deletion, checkout completion, invoice.paid and invoice.payment_failed. Configure Stripe's customer portal. Set the eight STRIPE_PRICE variables in .env.example to distinct, matching Stripe prices. Checkout reads the Stripe price before creating a session. Allow price reads on restricted keys. Monthly prices must match Studio at USD 99, Pro at USD 299 and Elite Agency at USD 599. Duplicate price IDs disable the affected plans. Subscriptions require a fixed price per unit, licensed usage and one month or year per period. Credit packs use a single payment. Use distinct signing secrets for platform and Connect events. Annual and pack pricing require a business decision. Monthly invoices grant 300, 1200 and 3000 credits respectively. Annual invoices grant twelve times these amounts up front. Set SMALL_PACK_CREDITS and LARGE_PACK_CREDITS per pack. Missing allocations disable those options. A first subscription uses a seven-day trial. BILLING_REQUIRED=true checks an active or trialing, unexpired subscription for paid AI requests. Templates remain free. Only allow pack purchases under the plan terms you publish.
- Test success, failure, cancellation, delayed events, refunds, duplicate deliveries and renewals. The current ledger supports single-line configured invoices and one quantity. A zero-dollar invoice updates the subscription without adding paid credits or a sale. Trial access uses any existing balance and configured starter credits. Test discounts, annual allocations and prorations against the actual Stripe catalog before launch. Test affiliate settlement with a captured test charge, partial refund and dispute before paying anyone.

## Provider setup and jobs

Keep local mailbox mode off outside a private development environment. Verify the sender domain in Resend, then set EMAIL_FROM, RESEND_API_KEY, EMAIL_DOMAIN_VERIFIED=true, COMMERCE_EMAIL=true and a separate random DELIVERY_SECRET of at least 32 characters. Keep this key stable while links are outstanding. Rotation invalidates pending confirmation, unsubscribe and receipt links. Provide alternate opt-out support before rotating. The opt-in form requires consent, serves a 24-hour confirmation page and records confirmation only after a second action. Each welcome message links to a local unsubscribe page. Suppression is checked before sending. Validate your sender identity, address, consent copy, unsubscribe requirements and provider bounce handling before using real contacts.

Use the built-in scheduler described in docs/release.md or schedule each command independently. Choose one approach per task. Keep one restricted service environment, no direct migration credentials, and monitor worker failures, age of queued jobs and provider limits.

| Command                   | Suggested cadence            | Purpose                                                                                                                                                                                           |
| ------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm run mail:due          | Every minute                 | Up to 100 mail jobs. Four attempts with at least five minutes between retries.                                                                                                                    |
| npm run audience:sync     | Every five minutes           | Send new consent and subsequent local unsubscribes to Kit when KIT_SYNC=true. Configure the encrypted v4 key in Audience and TOKEN_ENCRYPTION_KEY on the server. Six attempts, ten minutes apart. |
| npm run agents:due        | Every 15 seconds             | Claim up to ten new eligible inbound events. Requires separate workspace and server authorization.                                                                                                |
| npm run agents:followup   | Hourly                       | Move quiet automatic conversations to Handoff at 12 to 24 hours. No unsolicited follow-up is sent.                                                                                                |
| npm run instagram:sync    | Every 15 minutes             | Sync a batch of up to 100 accounts due for daily insights.                                                                                                                                        |
| npm run instagram:refresh | Hourly                       | Refresh expiring access tokens.                                                                                                                                                                   |
| npm run publish:due       | Every minute                 | Prepare and publish approved, explicitly queued media.                                                                                                                                            |
| npm run retention         | Daily after retention review | Remove expired authentication records, stale work, pending orders older than 30 days and unreferenced files. Clear expired download hashes and older receipts and attribution data.               |

For subscribers linked by the sync job, marketing delivery checks the Kit contact before sending and applies remote opt-outs. Existing unlinked contacts require separate reconciliation. Review failed jobs and verify delivery before retrying. The local mailbox is for authentication only.

## Release gates

- Complete Meta review, tester publishing, actual Stripe sandbox onboarding, verified email tests, Kit testing, cross-domain redirects and staging recovery exercises. Run workers against staging data and monitor retries before enabling public routes.
- Restrict body size, request duration and rates at the edge. Configure the private ClamAV socket described in production.md or the [authenticated scanner service](scanner.md). New image, PDF and reel uploads require a clean scan in production. Scanning does not sanitize files. Review older files separately and plan private object storage before scaling downloads. Private files are in PostgreSQL. Finished MP4 uploads are capped at 25 MB each and 20 queued files per workspace. Terminal release states remove queued bytes. Inspect stalled releases separately.
- The local database benchmark is not a full deployment test. Test upload memory, CDN range requests, realistic concurrent sessions, queue throughput and provider quotas on the intended infrastructure.
- Confirm privacy notice, terms, erasure of derivative data, retention and backup policies, anti-abuse controls, payment reconciliation and accessibility. TLS provisioning, unlimited historical Instagram backfill, free-form public comments, automatic recurring newsletters and automatic affiliate payouts are outside this implementation.

### Elite Agency

The proposed USD prices apply per shared workspace. Set the optional Stripe price IDs only after testing the recurring, licensed, quantity-one products in a sandbox.

| Environment variable     | Interval | Charge | Credits on paid invoice |
| ------------------------ | -------- | -----: | ----------------------: |
| STRIPE_PRICE_ELITE_MONTH | Monthly  |   $599 |                   3,000 |
| STRIPE_PRICE_ELITE_YEAR  | Annual   | $5,990 |                  36,000 |

Annual credits arrive in one grant. There is no separate monthly grant on an annual plan. A trial can open Agency desk without a paid invoice. AI actions still require a positive credit balance. Use distinct price IDs and the existing signed Stripe webhook. Verify checkout, renewal, duplicates, failed payment and cancellation in test mode before activating paid plans. Update the public waitlist copy at launch.

Agency desk uses the workspace’s existing profile permissions. Owners and admins can preview one profile. With an active or trialing Elite subscription they can manage the roster, build private campaigns and download each profile’s approved calendar for the next 30 days in UTC. A profile filter does not isolate users. Keep separate teams in separate workspaces. The CSV includes planned dates, formats and approved titles only. Run `npm run test:editor -- --agency-only` on the local test database for the two-profile rehearsal.

### Preparing monthly prices

Run `npm run stripe:catalog` in a private environment. Without a key it previews amounts offline. With a test key it checks configured price IDs or the Studio lookup keys in Stripe. Set existing IDs first if products were created manually without those lookup keys. After checking the account, `npm run stripe:catalog -- --apply` creates missing test prices and their products. Repeat with a live key and `--live` for a read-only live check. Only add `--apply` when ready to create missing live prices. Copy the three returned price IDs into the corresponding deployment. This command never creates subscriptions, activates checkout or modifies existing products. Test webhook delivery separately.

## Newsletter workflow

1. Use a separate workspace for each client. Changing the Instagram selection does not change the mailing list. In Audience, download the CSV template. Import at most 500 unique, opted-in addresses per file. Separate tags with a pipe and prefix custom columns with `field_`. Keep proof of consent. Import skips existing addresses, including past unsubscribes. Reconcile suppressions with Kit before migrating and pause overlapping sequences to prevent duplicates.
2. In Store, set the signup introduction, tag and welcome letters. Share `/s/{handle}?newsletter=1` after publishing. Confirmation starts the sequence. The first letter can link to an HTTPS resource. Anyone with that URL may share it. Leave a message blank to skip it. Follow-ups run on two increasing days within 30 days. A purchase stops subsequent welcome mail.
3. In Email marketing, start from scratch or use Adapt for email on existing content. Optional AI drafting uses three credits. Use `{{first_name}}` in the message for personalization. Save and review the draft, call to action and audience before scheduling. Customers have a paid order that has not been revoked. Prospects have never paid. An optional tag narrows either group. The worker checks eligibility again at dispatch.
4. For a subject test, add a store button and a second subject. Each eligible subscriber in the snapshot receives one version at most. The signed store link attributes purchases to that version. Forwarding a link can affect attribution. External buttons have no store attribution. Compare orders and revenue alongside delivery counts. Small differences in small lists are inconclusive.

Follow the [delivery checklist](release.md#scheduled-newsletters) before enabling campaigns. Use controlled test addresses for signup, confirmation, unsubscribe, bounce and complaint checks. Never use a customer list for smoke tests.

### Client senders and conditional welcome messages

Operators can set `WORKSPACE_EMAIL_SENDERS` to a JSON object keyed by workspace UUID. Verify each domain in Resend and confirm that the client controls the sender and reply inbox before deployment. Provision only identities authorized for that client. The application validates syntax and relies on the operator and provider for domain ownership.

```json
{
  "80000000-0000-4000-8000-000000000001": {
    "from": "news@example.com",
    "replyTo": "team@example.com",
    "address": "Client postal address"
  }
}
```

An unlisted workspace uses the platform sender and address. A malformed map blocks subscriber delivery. Receipts always use the platform identity. With campaigns disabled, confirmation remains available for simple lists without a welcome sequence or gift. Already issued confirmation links can still record consent. No welcome backlog is created while marketing is off.

For either follow-up, expand **Customize this follow-up by tag**. A matching subscriber gets the alternate message or skips that step if it is empty. Other subscribers get the default. Tag membership is checked again before delivery. Timing is set at signup confirmation and content is read at delivery. Check the sequence with a controlled signup before promoting it.

### Saved segments and scheduled flows

In Email marketing, open **Segments & flows**. Select everyone, customers or prospects, then optionally require a tag and exclude another. Only subscribers with consent count. Use a saved segment to prefill a campaign or start a flow. Each copy keeps its own rules.

Write two to six messages and review the saved copy before approving. The start time uses the entered IANA time zone. Later steps use elapsed 24-hour days, so local time can shift with daylight saving. Leave at least two days between steps. Every send must fit the campaign limits, including the 90-day horizon and spacing from other scheduled emails. A conflict rolls back the entire schedule.

Use **Review send times** to check dates in your time zone, even while sending is disabled. The server verifies subscriber IDs and addresses again at approval. Refresh and review if the group changes, even if the total stays the same. Scheduling fixes the group at up to 5,000 subscribers. Later signups never enter that group. Each delivery checks the rules again. For an ongoing signup trigger use the Store welcome sequence. Archive a scheduled flow to cancel remaining sends. Messages already in transit may arrive. Individual steps appear under Recent campaigns for review.

### Mail worker recovery

Each batch waits at least half a second after a provider attempt before starting another job. An HTTP 429 response ends the batch and defers the affected job by five minutes to one day according to Retry-After. Unclaimed jobs remain available for the next worker run. Inspect the provider account if throttling persists. A failed job in one workspace does not prevent the worker from trying unrelated jobs.

If a worker stops during its fourth attempt, the next worker marks the job failed. Check provider records for acceptance before considering a replacement. Use the job ID as the idempotency key when correlating attempts. Keep subscriber addresses and message bodies out of logs.

## One-month private Studio pass

Send Dan the complete private link. The fragment is a high-entropy bearer token. Keep only its SHA-256 digest in DAN_PAYMENT_LINK_HASH. Never log or commit the link. Rotate the digest if the link is shared by mistake. A bare page URL cannot open the invoice.

Payment uses a dedicated Stripe customer without an email, a single $1 USD invoice and card payments on Stripe's hosted invoice page. Auto-advance is disabled. Stripe must allow customer creation, invoice and invoice item creation, invoice retrieval and finalization, and PaymentIntent and charge reads. Do not send the invoice by email or enable automatic collection.

After paying, reopen the private link and choose Check payment status. The recipient can then sign in with their invited address, choose an unbilled Studio workspace they own, and activate the pass. One calendar month runs from Stripe's payment timestamp. Signed refunds still revoke the pass. The internal ledger identity has no valid email or credentials. It holds the reservation until activation. Keep invitation records when pruning events.

Use only the disposable local database and Stripe test mode for rehearsals.
