# Data model

The executable definitions live in lib/db/schema.ts. The SQL migrations include the grants and policies that Drizzle does not generate.

| Boundary | Records                                                                      | Invariants                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity | users, sessions, accounts, verification_tokens                               | Normalized unique email, provider identity pair, expiring token digests. Only privileged provisioning can grant platform admin.                  |
| Access   | workspaces, memberships, invites                                             | Unique member per workspace. Actor sees own memberships. Joining requires matching email, token and expiry. Database locks serialize redemption. |
| Brand    | brand_profiles, voice_samples, story_bank, design_systems, background_photos | One profile and at most one active design per workspace. RLS requires both active scope and membership.                                          |
| Owner    | audit_log                                                                    | Append-only to the runtime role. Actor, action, optional affected customer and timestamp.                                                        |

## Creator records

- Offers have per-product instructions, goal, keyword, integer minor units, currency and archive status. A profile has one audience and an optimistic revision number.
- Content pieces carry the draft JSON, platform, intent, active version and optional calendar instant and zone. Piece versions have a composite workspace and piece reference. Only the example flag and update timestamp can change in prior versions.
- Generation jobs have unique workspace and request keys. Credit events enforce one initial grant per studio and deduplicate spend and refund by job. The runtime has no credit update or delete privilege.
- Studio images store bounded WebP bytes. Post results hold manually entered aggregate interactions.
- Instagram OAuth states contain a one-use digest tied to user and workspace. Instagram accounts are globally unique, with encrypted access tokens bound to the workspace and provider account.

## Planned extensions

A profile starts with one default audience and offer summary. Future work includes multiple audiences and immutable price revisions. Separate offer-specific instructions from account permissions. Connect campaign, audience, product, content revision and approval using tenant-scoped composite foreign keys. An archived product must stop new sales actions while preserving historic orders.

Version each interview answer with source, confirmation and import permission. Store brand-local edit preferences with provenance, a clear reset and an opt-out. Do not mix imported social posts with system instructions. Downstream suggestions must resolve a single reader and the current approved offer. Do not retain raw speech beyond transcription by default.
