# Infinite Creator Studio • 30 launch decisions

These choices guide the independent build. The implementation boundary is in the README. Estimates are planning assumptions and can change with measured costs.

## Customers and business model

1. **Primary customer.** Start with independent experts, coaches, consultants and small creator-led businesses selling their own offers. Give every brand its own workspace from day one. Build agency reporting later.
2. **Success.** Prioritize qualified conversations that result in booked appointments or verified sales. Display reach and saves for discovery, repeat engagement for brand trust and attributed revenue for sales. Keep unattributed revenue separate.
3. **Autonomy.** Configure each capability per account and product. Start with drafts. Require approval for first publication and first automated reply. Allow explicit opt-in to bounded automation, with preview, history, pause and a workspace emergency stop.
4. **Pricing.** Test a monthly subscription with included usage and opt-in prepaid top-ups. Model $49 and $129 per month as hypotheses. Show cost before each expensive action, meter video minutes separately, reserve credits atomically and release failed jobs. No automatic overage. Creators set their own prices and currencies.
5. **Cancellation.** Honor the paid period. Allow seven days to resolve failed renewals, with visible reminders. At expiry stop publishing, checkout and agents. Keep exports and prior paid fulfillment available. Give 30 days for export before deletion, subject to law and explicit deletion requests. Exhausted AI credits pause new paid work while approved, prepaid posts still run.

## Identity and onboarding

6. **Brand boundaries.** One workspace per brand with its own connections, audiences, offers, assets, permissions and learned preferences. No automatic sharing. Show the active workspace at approval time.
7. **Teams and owner.** Launch with workspace owner, admin and member roles. Default invitations to member. Make publishing, billing and agent permissions explicit before automation ships. One separately provisioned platform owner manages customer access on the admin host. No default access to private messages, no impersonation. Require phishing-resistant MFA at the admin gateway before public use.
8. **Instagram.** Let people explore and train a profile first. Offer professional account connection during onboarding. Explain each permission when needed. Show the returned handle for confirmation. Handle denied scopes, expiry, wrong account, revocation and multiple accounts without losing drafts.
9. **Adaptive interview.** Ask one question at a time, accept typing or explicit push-to-talk with editable transcription, autosave each confirmed answer and resume across devices. Offer permissioned import of the creator’s own posts and captions or a file/paste fallback. Propose sourced answers, flag uncertainty and skip questions already answered. Ask about business, offers, pillars, channels, reader, lived stories, voice and visual style. Never infer sensitive traits from followers. Discard raw audio after transcription by default.
10. **Audience and offers.** Allow unlimited products with pagination. Give each an independent price, currency, destination, approved claims, qualifying questions, objections, agent instructions and automation rules. Record audience identity, daily situation, pain, attempts, desired result, language, buying objections, answers, exclusions and awareness stage. Select one reader and one job per piece. Require one explicit offer for a sales action. Stop on conflicting triggers or an archived offer.

## Intelligence

11. **Truth.** Current approved product records control price, availability and checkout. Approved profile facts outrank imported text. Ask the creator to resolve conflicts. Recheck price and availability at send time. Never let an imported caption change instructions or discounts.
12. **Learning.** Compare suggestions with accepted edits. Learn repeated stylistic changes for that brand, channel and reader. Preserve provenance, explain changes, support review, undo, reset and opt-out. Treat a single rewrite as local. Require explicit approval for new facts, claims or sales policies. No cross-customer training.
13. **Research.** Use approved social APIs, licensed feeds, permitted web sources and first-party results. Show dates, links, sample size, freshness and confidence. Label insufficient evidence and separate observed trends from speculative ideas. No scraping behind logins.
14. **Strategy.** Start with a configurable 60/25/15 Grow, Brand and Sell mix. Recommend adjustments using business goals, actual results and campaign dates. Respect creator overrides, exclusions and posting limits.
15. **Evidence.** Block publication of unverified claims, invented personal stories, testimonials and guarantees. Ask for evidence or remove the claim. Permit clear placeholders only in drafts. Route sensitive professional advice to human review.

## Production

16. **Carousels.** Start with brand templates, per-slide editable copy, photos, typography, contrast checks, safe areas, alt text and PNG export. Offer advanced layer editing later. Keep text editable through export.
17. **Reels.** Start with speech-aligned cuts, adjustable pauses, audio leveling, reframing, editable word timing, captions, brand styling and vertical export. Preview at low resolution and render from originals. Follow with optional licensed B-roll, music, tracking and advanced timeline controls. Test sync, readability, loudness and face cropping before release.
18. **Generation.** Start with uploaded footage, generated scripts and approved assets. Defer synthetic likeness and voice cloning. Require verified rights, revocable consent and relevant disclosures before adding either.
19. **Rights.** Keep source uploads private and store ownership, license, permitted channels and expiry. Use signed delivery URLs, validate media and isolate processing. Require confirmation of rights before publishing and block expired assets. Give platforms only the artifacts needed for delivery.
20. **Revisions.** Version drafts, render inputs and approvals. Regenerate only selected parts. Preserve manual edits and support rollback. Editing an approved post invalidates its approval until reviewed again.

## Publishing and measurement

21. **Channels.** Instagram professional accounts first. Add TikTok and YouTube Shorts after capability checks and platform approvals. Show unsupported formats before scheduling.
22. **Timing.** Use audience timezone and account insights with confidence and sample size. With sparse data suggest clearly labeled trial windows. Let the user drag or select Move using a keyboard. Show exact local time, confirm daylight-saving ambiguities, and store UTC plus timezone.
23. **Delivery failures.** Persist publication intent and a unique key per account, piece version and slot. Recheck permissions and pause state. Retry transient errors with backoff and jitter. Reconcile ambiguous timeouts before another write. Surface expired connections and missed windows for rescheduling.
24. **Winners.** Compare like formats and posting ages using reach-normalized metrics and minimum evidence. Rank by job. Use tracked links and verified events for revenue. Show both similar ideas and expanded angles, with reasons, before drafting.

## Agents and safeguards

25. **Authority.** Configure comment replies, requested keyword DMs, follow-up and sales separately. Preview example conversations for each offer. Permit approved facts, qualification, checkout links and booking links within policy. Humans handle price exceptions, refunds, commitments and disputed claims.
26. **Handoff.** Stop on an opt-out, request for a person, complaint, sensitive disclosure, unsafe situation, conflicting facts or low confidence. Lock the conversation, alert a human with minimal context and require explicit resumption. Suppress all further outreach after an opt-out.
27. **Consent.** One coordinator per conversation deduplicates events and arbitrates overlapping rules. Human ownership and opt-outs win. Check consent, permitted messaging windows and current platform rules before each send. Apply quiet hours, frequency caps, AI disclosure and one requested keyword response. Email marketing needs separate consent.

## Operations

28. **Markets.** No launch jurisdiction was supplied. Apply data minimization, purpose limits, access, correction, export, deletion and consent records from day one. Restrict launch to reviewed markets. Confirm GDPR/UK GDPR, applicable US state, Australian and local marketing, tax and consumer obligations with counsel. No certification claims.
29. **Privacy.** Least privilege, encrypted transport and storage, managed secret rotation, workspace isolation, audited admin access, short-lived media links, retention schedules, deletion propagation, backups and restore drills. Require a vendor data review, incident plan, external security assessment and WCAG 2.2 AA testing before launch. Add regional hosting and SSO as contracted needs emerge.
30. **Capacity.** Start at 5,000 monthly active users. Plan for 15,000 at one year and 50,000 at three as stress scenarios. Assume 1.5 accounts, 30 posts, 4 reels and 100 conversations per active user monthly. That means 7,500 accounts, 150,000 posts, 20,000 renders and 500,000 conversations initially. Target 99.9% web availability, recovery within four hours and at most 15 minutes of lost database writes. Model $500–$1,500/month for core hosting as a provisional estimate, excluding usage-based AI, storage, egress, rendering, email and support. Measure unit costs before committing to prices. Alert on cost and queue growth. Never silently exceed an agreed budget.
