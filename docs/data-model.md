# Data model

The executable definitions live in lib/db/schema.ts. The SQL migrations include the grants and policies that Drizzle does not generate.

| Boundary | Records                                                                      | Invariants                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Identity | users, sessions, accounts, verification_tokens                               | Normalized unique email, provider identity pair, expiring token digests. Only privileged provisioning can grant platform admin.                  |
| Access   | workspaces, memberships, invites                                             | Unique member per workspace. Actor sees own memberships. Joining requires matching email, token and expiry. Database locks serialize redemption. |
| Brand    | brand_profiles, voice_samples, story_bank, design_systems, background_photos | One profile and at most one active design per workspace. RLS requires both active scope and membership.                                          |
| Owner    | audit_log                                                                    | Append-only to the runtime role. Actor, action, optional affected customer and timestamp.                                                        |

## Planned extensions

A profile starts with one default audience and offer summary. In the onboarding phase normalize audiences and offers into many rows per brand. Store prices as integer minor units alongside currency and immutable revisions. Separate offer-specific instructions from account permissions. Connect campaign, audience, product, content revision and approval using tenant-scoped composite foreign keys. An archived product must stop new sales actions while preserving historic orders.

Version each interview answer with source, confirmation and import permission. Store brand-local edit preferences with provenance, a clear reset and an opt-out. Do not mix imported social posts with system instructions. Downstream suggestions must resolve a single reader and the current approved offer. Do not retain raw speech beyond transcription by default.
