# Production deployment and recovery

This release ships a single application image for the web service, background jobs and one-off maintenance. It expects external PostgreSQL 16, private malware scanning, a TLS reverse proxy and a secret manager. No infrastructure is created by the build.

## Build and rehearse

Use Docker with BuildKit and Linux x64. Run these from the project root.

```sh
docker build -t ics:release .
sh scripts/container-check.sh
sh scripts/restore-check.sh
```

The Docker build uses the lockfile and a pinned Node 24 base. Runtime dependencies include tsx for worker commands. The build context uses an allowlist. The container runs as UID 1000. An organization using a private certificate authority can supply its approved public CA bundle with `docker build --secret id=ca_bundle,src=/path/to/roots.pem -t ics:release .`. The mount exists only during dependency installation.

The first smoke test boots the image with no network, a read-only filesystem and no credentials. It checks login rendering, script policy, upload rejection and the difference between process health and readiness. The recovery drill creates an isolated temporary PostgreSQL instance, applies migrations, inserts a synthetic campaign, backs it up, restores into a second database and checks visibility with and without a workspace. It uses Docker and OpenSSL. Neither test uses customer data.

## Prepare a release

1. Review dependencies, image vulnerabilities, application permissions and the database changes. Record the tested image digest. Use that exact image on every replica so server action keys match. Avoid mixing builds when routing browser sessions.
2. Set up PostgreSQL with encrypted connections, a private network and encrypted backups. Create the restricted studio_app login without superuser, database creation, role creation, public schema creation or row-security bypass. It must not own application tables. Use a separate schema owner for migrations. Restore a recent backup in a segregated environment first.
3. Supply DIRECT_DATABASE_URL only to the protected migration job. Run `docker run --rm -e DIRECT_DATABASE_URL ics:release node --import tsx scripts/migrate.ts` with network access to the database. Apply all migrations in the release, currently through 0039. Serialize migrations across deployments. Confirm the schema and restricted grants before traffic moves.
4. Start a maintained ClamAV daemon on the host or in a separate service. Expose a private clamd.sock in a dedicated directory readable and connectable by UID 1000. Set StreamMaxLength, MaxFileSize and MaxScanSize above 25,000,000 bytes. Require current signatures, alert on stale updates and configure the daemon to flag exceeded limits. Do not expose its unauthenticated TCP port. Test with an approved harmless fixture. An OK scan cannot guarantee a file is safe. Previously stored media requires separate review.
5. Use a verified sender or configured Google credentials for login. Set different HTTPS studio and admin origins, APP_URL without a trailing slash, ADMIN_HOST without a scheme, a random AUTH_SECRET of at least 32 characters and LOCAL_MAILBOX=false. Use independent signing and encryption keys. Keep live features disabled while testing. Follow docs/release.md for additional worker and integration settings.
6. Provide separate private runtime files via WEB_ENV_FILE and WORKER_ENV_FILE, both outside the repository. Set CLAMD_DIR to the host socket directory and STUDIO_IMAGE to the tested image. Set STUDIO_WORKERS in the worker environment only. Remove migration and provisioning credentials from both. Run `docker compose --env-file /dev/null config --quiet` with those deployment variables exported. Start only the web service with `docker compose --env-file /dev/null up -d web` until worker authorization and staging checks are complete. The example exposes web on loopback port 3000.
7. Terminate TLS at the edge. Reject unknown authorities, preserve the original Host, overwrite forwarded headers and restrict the admin origin with MFA at the identity proxy. Allow verified storefront hosts only. Apply per-client request and connection limits, body size limits and timeouts. Never cache private HTML. Redact cookies, tokens, email addresses, request bodies and query strings in access logs.
8. Verify your owner identity on the studio. Provision the platform owner via the dedicated owner command in the protected job described in README.md. Verify separate admin sign-in, sessions and suspension in staging. Run `docker compose --env-file /dev/null exec -T web node --import tsx scripts/readiness.ts`. It checks all integrations, including optional features that may intentionally remain disabled. Record exceptions explicitly. Test approved delivery paths with sandbox accounts. Enable only approved worker names and run `docker compose --env-file /dev/null up -d worker` when ready.

## Monitoring

Send requests with the studio Host header. GET /api/health/live returns 204 when the web process answers. The Docker health check uses this path. GET /api/health/ready returns 204 when the basic runtime settings, login configuration, restricted database checks and scanner ping pass. Otherwise it returns 503. The result is cached in process for five seconds. This check cannot verify credentials, domain ownership, provider approvals or signature freshness. Use a separate readiness probe before forwarding traffic.

The login-link limiter allows five requests per address and host class over 15 minutes. Global minute limits are 120 studio and 20 admin requests. Each workspace has ten-minute limits of 60 image, 25 PDF and 12 reel attempts. A storefront allows 120 checkout attempts per minute. Review these defaults with measured traffic. These limits use shared PostgreSQL counters keyed by a server-side HMAC. The retention job clears expired counters. Additional edge protection remains necessary.

Monitor database pool saturation, disk usage, queue age, worker failures, rejected uploads, scanner latency and webhook failures. The owner portal shows the latest scheduler state. Use the documented worker shutdown grace period. Do not rely on process health alone to measure scheduled delivery.

## Rollback

Stop new worker claims, drain in-flight work and retain provider IDs. Route traffic to the previous tested image only after checking schema compatibility. Keep backups and encryption keys available. Never restore production over an active database. Restore to a separate instance, run isolation checks, verify data and reconcile payments, posts and messages with the providers before resuming work. Do not replay uncertain sends. Measure recovery time and data loss against agreed objectives. The synthetic rehearsal does not demonstrate recovery of a production-sized backup.

## Local load tests

Use a clean checkout with Node 24 and the generated local PostgreSQL configuration. Run the tests sequentially. Stop the development server before building. The three benchmarks accept only the local helper's database connection format and require local mailbox mode.

```sh
npm run db:local
npm run db:migrate
npm test
npm run capacity
npm run capacity:webhooks
npm run build
npm run stress
npm run stress -- --extended
```

The database test exercises 5,000 workspaces with 50,000 drafts and checks the last page of the owner directory. The webhook test calls the Instagram handler directly with 550 signed synthetic deliveries and verifies that 500 unique messages remain across 25 contacts.

The HTTP benchmark starts its own production server on loopback port 3187 in a temporary directory with a fresh session secret and no provider credentials. Each synthetic creator has 20 drafts. The server uses the three-connection Vercel pool setting. The test rotates authenticated requests across Overview, Planner, Performance, Idea Bank and Reels. It checks status, session identity, planner draft ownership, cache controls and script policy. After four warm-up requests it runs at 4, 16 and 32 concurrent clients, then returns to 4. Extended mode adds 4,096 requests at 64 concurrent clients. Each client waits for its response before sending another request. The output contains aggregate JSON lines. Any failed check fails the run. Fixtures are removed on normal completion or a caught test failure. Use a disposable database in case of forced interruption.

Record latency percentiles on equivalent hardware before setting deployment thresholds. These tests exclude browser asset downloads, login delivery, real integrations, transcoding and production network latency. Before launch, validate the intended traffic mix and sustained job backlog on isolated staging infrastructure.

## Health alarms

The Compose worker probe reads the shared schedule every 30 seconds. Alert on unhealthy status. A missing enabled job, an expired lease, a job overdue by more than two minutes or three consecutive failures fails the probe. Inspect the owner portal and provider delivery records before retrying jobs. The schedule reflects the worker fleet. Monitor process restarts and individual replica availability separately.

Web readiness checks that the runtime login has no role memberships or replication privileges. Public application tables need row security, a policy and a separate owner by default. The narrow exception list in lib/db/runtime.ts covers shared authentication and operational tables. A workspace_id column always requires protection. Keep extension tables outside public. The restore rehearsal verifies both a healthy schema and rejection of a new unprotected fixture table.

## Investigating a failure

Search the Vercel runtime logs for the support reference shown on the recovery screen, with the approximate time and deployment. For a container deployment use the application’s stderr stream. Numeric Next.js digests may recur for the same error. A reference is a lookup aid and cannot authorize an action.

- `studio.request_failed` identifies an uncaught framework request by area and operation. It omits request paths, headers, exception text and stack traces.
- `studio.failure` identifies a handled operation or a browser report. Filter by source, operation and category. Browser reports are untrusted. Corroborate them with server events and saved state before taking action.
- Check the saved draft, payment record or delivery status before retrying a write. An interrupted response can follow a successful commit. Never replay an uncertain send automatically.

Guest editor, carousel and prompter failures stay in the local browser console. Other client reports use a same-origin POST to `/api/diagnostics` without cookies or referrer. Only predefined operations and categories plus a random reference are accepted. Reports are best effort. The browser suppresses the same operation and category for 30 seconds. Each server instance accepts up to five per pair and 60 total per minute. These limits protect logging volume and do not replace edge rate limits. Blocked requests, offline devices and origins other than APP_URL can prevent delivery.

When adding a recovery path, use `reportFailure` with a fixed operation from `lib/failure-events.ts`. Keep expected validation feedback inline. Use `UserError` only for messages written for users. Never pass database errors, provider responses, raw exception text or imported content to the UI. Configure access controls, retention and redaction separately for platform and framework logs.

## Following an operation

- Search runtime logs for `studio.operation` and a static handler label from `lib/trace-operations.ts`. Each completed API handler, server action and claimed scheduler job records its outcome and elapsed milliseconds. HTTP results include the status. A returned action or redirect only describes how the handler exited. Check the business record before retrying any payment, publication or other irreversible operation.
- Follow a server-side `studio.failure` reference to its `traceId` and search for that ID. Nested calls and spawned workers record the calling operation as `parentId`. The failure count covers reports inside that operation, excluding child operations. Browser reports are independent of server traces. Blocked or unsuccessful diagnostic requests fall back to the local browser console.
- `studio.routing` records page dispatches and middleware rejections by coarse area. A dispatch does not guarantee a successful render. Check `studio.request_failed` and the hosting platform's access logs for rendering errors, timeouts, process termination and cached responses.
- Slow operations (five seconds or longer), handled failures and rejections log warnings. Uncaught failures and HTTP 5xx responses log errors. Framework control flow and cancellations remain distinct. Idle job polls and ordinary diagnostics submissions skip completion logs to avoid noise and amplification.
- Register fixed labels and wrap new handlers in `track` or synchronous handlers in `trackSync`. Never derive labels from request parameters. Run the trace coverage tests after adding routes or actions. These operational logs use the host's retention policy and are not a durable audit trail.
