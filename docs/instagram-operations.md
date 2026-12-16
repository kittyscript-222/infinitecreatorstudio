# Instagram operations

## Safe local review

Install the locked dependencies with npm ci, apply all migrations with npm run db:migrate and start the app as described in the README. Leave all Instagram feature switches false. Never use a production database for tests. The tests use mocked provider traffic.

1. In Offers, create an offer with a price, keyword, goal and reply instructions.
2. In Automations, set the time zone, reply hours and turn limit. Enable the workspace rule. In AI agents, start a practice comment containing the keyword. Check the suggested offer and simulate a reply. Practice conversations cannot send to Instagram. A request for an AI draft can still use provider credits when configured.
3. Open Pipeline to pause or hand off the conversation. Try a second practice message with an opt-out. The agent must refuse it. Owners and workspace admins manage the inbox and audience. In Audience, record only explicit email consent with a source. Unsubscribe suppresses repeat additions. Instagram contact alone never subscribes anyone.
4. Create an Instagram carousel, submit it, approve it and choose a future slot in Planner. Open its review page again. Publishing remains disabled locally. Changing the draft invalidates approval and its planned release.

## Unified Login staging

When Unified Login omits the token lifetime, Studio checks Meta’s token metadata. A verified system user with an explicit zero expiry gets a 30-day local review window. The earlier data-access deadline takes precedence. If inspection is unavailable and the profile is verified, Studio falls back to one hour.

For expired Studio access, select the handle in My studio and choose **Check access with Meta** in Instagram settings. This requires a valid grant for the same app and account with a verified lifetime. If verification fails, use **Connect Instagram** with the same account. Disconnecting deletes synced data. Rechecking never requests additional permissions or subscribes the account to messages.

Use separate Meta apps when staging and production both need live Instagram callbacks. In the owner portal, expand Instagram · Unified Login setup for the exact environment URLs. Register each URL on the matching app. Never move the staging webhook to production while testing.

Workspace owners and admins can use Settings → Instagram → Check permissions for Unified Login. This is a read-only inspection of the selected connection. Missing means the scope is absent from an explicit grant list. Unconfirmed means Meta did not provide enough information to verify the asset or grant. Listed scopes alone do not establish that Insights or webhook delivery works. After changing the login configuration, reconnect the same account, refresh Performance and verify both live delivery timestamps separately. A green scheduler run alone cannot establish access to metrics.

For newer Meta apps set `META_LOGIN_CONFIG_ID` to the numeric `config_id` in the generated Unified Login URL and use its `client_id` for `META_APP_ID`. Register the exact staging callback. The studio supplies a short-lived, single-use state. Always start in Settings → Instagram. Never reuse the dashboard’s placeholder state. Review the selected assets and permissions in Meta, since this configuration controls the consent screen independently of Studio feature switches. Keep publishing, sending and automation off during validation.

The staging adapter exchanges a code at the Facebook Graph endpoint and checks Instagram’s professional profile endpoint. For Unified Login, it can also resolve a scoped Instagram asset, an assigned account or an Instagram business account linked to a Page. If more than one account is returned, reconnect with only one selected. Facebook Graph connections use the resolved asset ID for media requests and require reconnection when the provider grant expires. Numeric profile diagnostics follow the order of lookup attempts and exclude tokens and account identifiers. These steps need a live tester before promotion. Confirm the returned account identifier matches signed webhook events and verify renewal before enabling a refresh worker. If the token or profile fails validation, check the current Meta token and asset selection requirements. Never log codes, secrets, callback query strings or tokens.

## Staging and review

Use a Meta tester and an isolated HTTPS environment with the mailbox disabled. Set APP_URL, INSTAGRAM_REDIRECT_URI, META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION and TOKEN_ENCRYPTION_KEY as described in creator-workflows.md. Configure the callback at /api/instagram/callback. Review current Graph endpoints, policies and permission names against the selected version. Confirm the account identifier returned by Login matches webhook and deletion identifiers. Reauthorize after scope changes. Complete required business verification and app review before onboarding real accounts.

- INSTAGRAM_INSIGHTS requests insight access. Sync in Instagram settings reads up to 25 recent posts per account with a five-minute cooldown. Rows without complete statistics or positive reach are skipped. Repeat sync updates the existing external post while preserving intent. Manually logged duplicates require reconciliation. Posting hours are estimates from recorded engagement.
- INSTAGRAM_INBOX requests message and comment access. Set an independent META_WEBHOOK_VERIFY_TOKEN and configure /api/webhooks/instagram for messages and comments. Use Subscribe inbox on each account. The endpoint authenticates the raw body, accepts up to 512,000 bytes and 100 events and records supported text events together before acknowledging. Retry failed deliveries with the original identifiers. Keep provider calls out of ingress.
- INSTAGRAM_SEND also requires inbox access. Keep it off during ingestion tests. A reviewer approves sends by default. To enable automatic sending after provider review, the server must also enable INSTAGRAM_AUTOMATIC and the workspace must separately enable automatic mode. Only new inbound messages are queued. Keyword comments use the public catalog description. Offer DMs can share the message, voice and offer guidance with Anthropic and consume credits. Confirm processing consent first. A comment maps to a private reply. A separate opt-in permits a fixed public acknowledgement after confirmed private delivery. See the [release guide](release.md) for that option and the bounded history import. Cold outreach and autonomous follow-ups are disabled. The app enforces a 24-hour cutoff, configured hours, opt-outs and turn limits. Treat sensitive cases as human handoffs. Verify provider limits independently. Check Instagram directly for stuck or unknown attempts before further action.
- INSTAGRAM_PUBLISH requires an independent MEDIA_SIGNING_KEY of at least 32 random characters. Only queue an approved Instagram carousel or a separately reviewed finished MP4 with consent, a valid account and a future slot. A signed, short-lived link lets Meta fetch each JPEG or the queued MP4 while its job is active. Keep the Inter font package and native canvas dependency in the worker and web deployments. Do not cache signed responses.

## Verify live inbox delivery

1. In **My studio**, select one connected professional handle and open **Instagram → Live inbox**. **Check subscription** reads Meta’s account subscriptions and matches this app’s ID. A missing field means that channel still needs a subscription. An incomplete or unavailable response leaves the status unconfirmed.
2. If authorized to receive inbox data for the account, choose **Subscribe inbox** to request messages and comments. Check again. A subscription alone does not prove delivery.
3. Note the current timestamps. From another eligible tester account, send a new text DM and add a new text comment to a post on the selected account. Avoid importing history while testing. Studio deduplicates imports and notifications by event ID.
4. Choose **Refresh deliveries** and confirm that each timestamp advances. Times are in UTC and reflect when Studio stored the event. Only inbound deliveries for this connection count. Imports, practice conversations and repeated notifications cannot advance these timestamps. Refreshing reads the workspace without calling Meta.
5. If one channel stays empty, check its field in Meta’s webhook dashboard, app permissions, tester eligibility, the selected account and the callback host. Keep outbound actions disabled. Never include private messages, login links or tokens in a support request.

## Scheduled jobs

Use a scheduler with the same release, secrets and restricted database role as the web process. The commands are single passes and require .env for the supplied npm scripts. Never expose a migration connection to the running service.

- Run npm run instagram:refresh hourly with configured credentials. It processes up to 100 accounts expiring within ten days per pass. Failed refreshes wait eight hours. Reconnect expired accounts manually.
- Run npm run publish:due every minute only when outbound publishing is authorized. Three workers share each batch. Monitor queue depth, age, worker failures, token expiry, provider errors and account quotas. A slot missed by over 30 minutes fails. Abandoned final attempts are marked unknown. Check the actual account before intervening. A request already sent cannot be recalled.
- To stop delivery, disable the outbound switches, stop the worker schedule, restart web and worker instances and inspect pending jobs before reenabling. Cancel obsolete jobs. Revoke access at Instagram when necessary.

See [commerce and automation operations](commerce.md) for daily sync, optional agent processing, handoff reminders, video limits and cleanup schedules.

## Data handling and launch gates

Register POST /api/meta/data-deletion for form-encoded signed requests. The handler verifies HMAC and issue time, erases matching connection records in one transaction and returns a status URL backed by a hashed receipt. Retried requests with the same signature cannot erase a later reconnection. Disconnect also deletes related conversations, synced statistics and release history. This includes opt-out state, so review suppression handling before reconnecting. Removing an account cannot retract already delivered content.

Edited brand samples, customer-authored drafts, revisions, subscriber records, backups and any copies held by providers require separate privacy review and erasure procedures. Imported captions currently merge into editable samples. Validate identifier mapping and deletion scope with real tester requests before representing deletion as complete. Redact request bodies, credentials, signed media paths, status URLs and query strings at proxies, workers and telemetry. Apply edge rate limits and timeouts. Define retention, incident response and backup restoration procedures. Test actual network latency, provider failures and webhook throughput before expanding access. Local database measurements do not establish production capacity or compliance.

## Reproducible local checks

Run npm test against the disposable local database, followed by npm run capacity and npm run capacity:webhooks. The latter runs the Next.js POST handler in process with a synthetic secret and removes its test workspace. It sends ten bursts one second apart. Each contains 50 unique signed messages and five repeats. The benchmark checks acknowledgement status, a five-second time limit and stored totals.

On December 12, 2026, 25 concurrent clients ran 5,000 membership, profile and planner reads over 5,000 workspaces and 50,000 drafts in 8.21 seconds. The 95th percentile was 61.1 ms. The last customer page took 18.7 ms. The webhook run stored 500 unique messages for 25 contacts from 550 requests with 60.1 ms at the 95th percentile and a maximum of 66.8 ms. These checks exclude HTTP transport, middleware, production hosting and provider traffic.

## Switching accounts

Owners and admins can select an Instagram profile under My studio on desktop or inside Menu on mobile. A single connected account is selected on first visit. All accounts restores the full workspace view. Selection filters inbox, pipeline, account settings and post results. It supplies a default destination for new posts when permitted. Existing queued destinations, drafts, brand samples, automation rules and team access stay with the workspace.

Use Add account for a personal profile without Meta sign-in. The browser remembers up to 12 manual handles per user and workspace in a cookie for 180 days from the last update. This is a label only. Anyone using it posts through Instagram and records performance manually. Forgetting a handle leaves shared records in Performance. Select All accounts or add the handle again to find those records. Live operations still require a valid professional connection and the relevant permissions.

## Checking the live inbox

In AI agents, select the receiving handle in My studio. Filter by **With live DMs** or **With live comments** to find conversations with at least one matching inbound webhook. Imported history and practice messages alone do not qualify. Opening a match shows the full conversation.

While the tab is visible, the inbox checks delivery timestamps every 30 seconds and checks again when the tab becomes visible. The alert respects the selected account and channel. It can include activity outside the current search, stage or page. Copy any unsaved edits before choosing **Refresh inbox**. Clear filters if needed. Switching accounts in another tab requires reopening the conversation before drafting with AI, changing its stage or sending a reply.

## Keyword voice notes

Apply migration 0038 before deploying the application and the agents worker. The app and worker must share APP_URL and the Instagram token encryption key. Meta must be able to fetch HTTPS GET and HEAD requests under `/api/publish/media/voice/`. Suppress URL logging for that path at the proxy. The link authorizes playback for 15 minutes and stops working when the note is removed or replaced. Keep the source recordings private. Deleting a recording cannot retract messages already sent.

In Offers, set a unique keyword. In Automations, expand Voice note under the matching offer. Record or upload audio you have permission to share, listen to it and save. Studio converts it to a mono MP3 in the browser. Saving activates the recording for new matching DMs across the workspace when Autopilot is on. Changing the keyword or archiving the offer removes the saved audio.

Test the keyword with Direct message selected. Check the reply schedule and cap. Use an authorized Instagram tester in staging for a live check after enabling the standard inbox, delivery and automatic reply settings. Verify that the recipient can play one audio attachment and that the inbox records the result. The initial private response to a comment remains text. DMs without a matching recording follow the usual text rules. Check uncertain sends in Instagram before replying manually.

## Review unconfirmed replies

Owners and admins can open Conversations and select **Check delivery in Instagram**. The list shows the oldest ten uncertain sends for the selected account, including sends left in progress for at least two minutes. An unresolved send holds subsequent replies in that thread. Check the receiving account, sender, channel and time in Instagram.

- Choose **I see it in Instagram** if the original message is visible. This records a manual verification. Existing pauses and opt-outs remain in effect.
- Choose **Unsure · pause replies** if you cannot verify it. Investigate in Instagram before manually resuming the thread.

Both decisions add an internal entry. Neither decision resends the original or triggers a reply to intervening messages. Review those messages manually. Attempts still count toward rate limits.

## Validate the recording before enabling delivery

1. Leave live sending disabled. Save a recording against a test offer and choose **Test voice reply**. This sets a fresh direct message at the opening hour in the preview only.
2. Choose **Preview matched recording** and check the words and audio. Change the sample to STOP and confirm that playback disappears. Try a message age of 24 hours and a second matching keyword. Both must prevent automatic replies.
3. Switch the preview to Comment. Verify the proposed private text response. Reload the page to confirm the actual reply mode has stayed the same.
4. Use **Instagram activity** in Automations to check account expiry, seven-day incoming and confirmed counts and outstanding reviews. Counts include verified manual outcomes. Practice and imported history are excluded. A voice note is also counted in the reply total. Connection expiry is independent of the account's delivery permissions.

### Release and rollback

Apply migration 0038 before deploying the web service and workers. The migration adds a separate table and leaves existing replies and rules in place. Run the Supabase rehearsal and the isolated restore test. The build must reject absent recording storage, disabled row security, unexpected API grants or missing application privileges. Verify the readiness endpoint and the signed-link rejection check after rollout.

If delivery is uncertain, pause the workspace automation and check the original thread. To stop sends across the service, disable INSTAGRAM_SEND and INSTAGRAM_AUTOMATIC on all workers and web deployments, then restart or redeploy them. Keep sends disabled during a rollback to an older build, which might otherwise substitute text for voice notes. Preserve the new table and migration history for the next deployment.
