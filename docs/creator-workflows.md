# Creator workflows and release checks

## Local walkthrough

1. Sign in to the creator host and open Train your voice. Use the guided questions or All questions. Enter audience language, stories and the offer. Wait for Saved before switching views. The completion meter counts 20 core questions. The last two configure an optional introduction slide.
2. Import a text file or JSON array of posts in The voice. The importer also accepts an object with a posts array. It reads captions and titles, up to 12,000 characters. Dictation uses browser speech recognition where available. The browser vendor may process audio.
3. In Offers, give each product its own price, currency, keyword, conversion goal and instructions. Only admins and owners can edit the catalog. Manual review is the default. Configure automation separately. List paid offers in Store.
4. In Design system, choose a preset, adjust the palette and typography and save. A reference screenshot stays in the tab. Image Library stores private WebP backgrounds in PostgreSQL. Each workspace currently has 100 slots. Input is limited to 900 KB and 20 megapixels per image. Use private object storage with a malware scanning pipeline and deletion policies before scaling media.
5. In Trend Radar use a public topic. The free path counts text matches in supplied samples. It cannot establish a live trend. With a configured provider the research path requires web results. Check sources before using them. Move a research result into Idea Bank, then choose a carousel or script.
6. Carousels default to seven slides. Check each line and review the caption. Save changes before leaving. PNG export uses the current editor contents and includes a text caption in the archive. Draft scores use fixed rules. They do not predict reach.
7. Reel Studio creates five estimated beats. Adjust timing and save before opening Teleprompter. Choose the duration, attach local footage, choose a start point and review the crop. Export a script, SRT or captioned WebM or MP4 in a compatible desktop browser. Video capture runs in real time. Keep the tab visible. Inspect the final file for timing and audio quality before posting.
8. Planner uses UTC initially. Set your zone before choosing a slot. A manual time overrides suggestions. A repeated hour with the best mean engagement becomes a suggestion after eight logged posts on that platform. The window uses up to 200 recent results across platforms. This estimate can be biased by sparse posts and small audiences. Saving a revised draft removes its planned slot. Planner displays the most recent 500 drafts. Log a result manually in Performance or sync a configured Instagram account. Approved Instagram carousels and reels have a separate publishing queue.
9. Clear saved writing examples from Plan. Version history remains available. Disable future example use in Train your voice.

## Optional integrations

Set ANTHROPIC_API_KEY and ANTHROPIC_MODEL on the server. The model must support the Messages API and web search for research. STUDIO_TRIAL_CREDITS defaults to zero and accepts integers up to 1000. Set it before the first paid reservation for a workspace. Reservations are serialized per workspace. Transient failures refund the spend. The next reservation reconciles unfinished jobs older than three minutes. Before public access, add signup abuse controls, provider budget limits, background reconciliation and provider retention agreements.

When enabled, generation sends the supplied creative brief and applicable profile, source, selected offer, style and up to three recent saved writing examples to Anthropic. No fine-tuning is performed. Research excludes private profile context. Review customer consent, redaction, retention and deletion requirements before using real client material.

For Instagram Login use an HTTPS APP_URL with no trailing slash, META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION set to a supported version such as v23.0, INSTAGRAM_REDIRECT_URI matching APP_URL plus /api/instagram/callback, and TOKEN_ENCRYPTION_KEY containing 32 random bytes encoded in base64. Supply secrets through a managed secret store. Keep query strings out of proxy, network tracing and application logs. Basic access supports caption import. A second workspace cannot claim an existing account. Disconnect deletes the encrypted token and related synced data. Revoke the app in Instagram settings separately.

See [Instagram operations](instagram-operations.md) for feature switches, signed callbacks, staging tests, renewal, scheduled carousel delivery, data retention and remaining launch gates. See [commerce operations](commerce.md) for billing, merchant checkout, delivery, subscriber sync and welcome automation.

## Local verification on December 12, 2026

The database benchmark seeded 5,000 workspaces and 50,000 draft records. Across 25 concurrent clients and a ten-connection pool, 5,000 membership, profile and planner read sequences took 9.32 seconds with a 69.4 ms 95th percentile. The final admin page query took 11.7 ms. This excludes HTTP, authentication, network latency, provider traffic, video encoding and production infrastructure. Repeat with npm run capacity against the isolated local database.

A browser walkthrough used a disposable creator account, filled all interview questions, verified completion after reload, added a priced offer, uploaded an image, created and revised a seven-slide draft and inspected the downloaded ZIP. It also exported a short test video, planned a draft and logged a historical post. Synthetic data was removed after the run.

## Team review and content recovery

Open Content library to search by title, topic or caption across all saved items. Filters and pagination are preserved in the URL. Open an item to compare the last two saved versions, read feedback or duplicate it as a new draft. Carousel previews use the export renderer. Review of a reel covers its script and style settings. The source video remains on the editor’s device. A reviewer can separately upload a finished MP4 for an approved release.

Members can submit carousels and reels, add comments and archive drafts. Workspace owners and admins can also request changes with a required note, approve the submitted revision, reopen it, archive reviewed items and restore archived items. A solo owner can submit and approve their own work. A stale review action fails if another change wins the race. The activity feed starts at migration 0008. Earlier actions have no attributed events.

Editing content clears its approval and calendar slot. Changing a linked offer or removing a linked photo clears both as well. Declining a submission or reopening an approved post removes the planned time. Calendar slots can be tentative and exports remain available for drafts. Approval records team sign-off only. It does not send anything to a platform or restrict manual posting outside the studio.
