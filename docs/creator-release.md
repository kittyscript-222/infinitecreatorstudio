# Release checks for public creator tools and billing

Run against the exact release commit. Keep customer records, live charges and production database URLs out of rehearsals.

1. On the isolated Linux CI database fixture, run the repository check workflow. Require a production build, type checks, tests for authentication, workspace isolation, subscriptions and invoice replay, and successful backup restore verification. Record the commit and results.
2. Run npm run stress with CHROME_BIN pointing to Chrome and the disposable local database. The browser stage checks carousel recovery, PNG dimensions, saved projects, script recovery, subtitle exports, keyboard dismissal and page width at 390, 768 and 1440 pixels. Recheck touch and file downloads on a physical iPhone and Android device before declaring mobile support.
3. In Stripe test mode with isolated test accounts, verify a first trial, returning subscription, one-time pack and duplicate event delivery. Confirm exactly one credit grant per invoice in the intended workspace. Stop rollout on any mismatch.
4. Run npm run test:monitor on the fixture. Check deployment health, browser recovery and carousel export errors, webhook delivery and queue failures against the previous deployment. Do not log scripts, images or billing identifiers. A quiet error log alone does not prove that monitoring works.
5. Rehearse a restore into a separate empty database. Compare fixture counts and workspace access, then remove only the disposable copy. Verify the last successful backup time and recovery duration before release.

## Stop and recover

Block promotion on lost edits, erroneous credits, inaccessible exports, failed workspace checks or an unverified restore. If a regression is live, stop rollout and revert the offending commit on current main, preserving unrelated work. For an urgent outage, confirm the last healthy deployment and schema compatibility before rolling back the affected Vercel project. Recheck health and repeat the failed flow. Never replace a live database during a rehearsal.

Recovery is per browser tab. Download the project or script and timed captions before closing the tab. After clearing recovery, reload and confirm the restore option is gone.
