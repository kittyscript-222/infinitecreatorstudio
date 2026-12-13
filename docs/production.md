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
3. Supply DIRECT_DATABASE_URL only to the protected migration job. Run `docker run --rm -e DIRECT_DATABASE_URL ics:release node --import tsx scripts/migrate.ts` with network access to the database. The required migration is 0025. Serialize migrations across deployments. Confirm the schema and restricted grants before traffic moves.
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
