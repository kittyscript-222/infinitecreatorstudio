# Architecture and launch gates

## Current boundary

The Next.js App Router serves a static marketing page and dynamic server-rendered creator and owner views. Middleware validates the host, normalizes forwarded origin headers and routes the admin hostname to the owner portal. The owner query independently checks host, role and suspension on every read and action. Customer queries return identity and login status, never content. Reads and mutations write an audit event in the same transaction.

Auth.js issues host-bound database sessions. The adapter stores SHA-256 digests of high-entropy session tokens, scopes one-time email tokens to their host, and stores only Google account identifiers. Session lifetimes are 30 days for creators and one hour for the portal. Suspension, accepting a membership and granting owner privileges revoke existing sessions. The first customer has no special privileges. Invite codes are email-bound and expire after 24 hours.

PostgreSQL 16 is the system of record. The application uses a restricted runtime role, transaction-local tenant context and a pool capped at ten per process. Use a transaction pooler in production and cap combined connections across replicas below the database budget. Give deployment and owner provisioning separate direct access in a protected job. Never give the web runtime a migration password. Auth and owner services are privileged application modules. Database RLS supplements server authorization and does not protect against a compromised runtime.

## Growth plan

Keep one transactional application. Use a durable outbox and asynchronous workers for imports, generation, media, scheduled publishing and incoming webhooks. Separate rendering capacity from the web processes. Apply tenant quotas, bounded concurrency and cost reservations. Enqueue by due time and account, retain idempotency records and reconcile uncertain remote writes. Add replicas based on saturation and the oldest queued job. Keep media in private object storage. Scale on measured request rates, media minutes and queue delays, not monthly user count alone.

At 5,000 active creators the planning scenario in decision 30 implies about 5,000 posts and 667 renders daily. At a fivefold publishing peak this averages roughly 17 posts per minute. Test aligned bursts at the top of the hour separately. A local run of npm run capacity used 25 concurrent loops over 5,000 distinct workspaces. It performed membership and scoped profile reads, checked the last customer page and removed fixtures. This excludes HTTP, authentication, external integrations and rendering.

## Before public traffic

- Configure HTTPS, strict transport security, a trusted proxy that strips client forwarding headers, and a separate admin origin behind enforced phishing-resistant MFA. Prevent direct origin access. Redact callback URLs from access logs. Replace inline script allowances with nonces or hashes before launch.
- Configure verified transactional email, DNS and optional Google OAuth. Bind a verified owner out of band. Check account recovery, session revocation, email scanner behavior, login enumeration and redirect safety. Re-evaluate the Auth.js prerelease before launch.
- Add distributed edge throttles for IP, workspace and public routes. The email request limit alone is insufficient. Expire obsolete session, invitation and token rows. Add monitoring, alerts and tested restoration. Restrict audit access and define retention.
- Run external review, accessibility checks and end-to-end load tests at the agreed traffic mix. Measure p75 LCP under 2.5 seconds, INP under 200 ms and CLS under 0.1 separately on desktop and mobile. Verify tenant isolation for every new resource.
- Resolve legal basis, vendor agreements, user consent, deletion, export, regional restrictions and applicable platform reviews. The app has no compliance certification.
