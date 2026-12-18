import { sql } from "drizzle-orm";

// Join against content_pieces c, scoped by the caller. The latest matching
// version keeps layout-only changes from hiding a saved writing example.
// A reset clears v.learn, so subsequent layout edits can't revive old copy.
export const learnedCopy = sql`join lateral (
  select v.created_at from piece_versions v
  where v.workspace_id=c.workspace_id and v.piece_id=c.id and v.learn
    and v.data->'lines'=c.data->'lines' and v.data->>'caption'=c.data->>'caption'
    and (v.data->>'brandId') is not distinct from (c.data->>'brandId')
    and (v.data->>'avatarId') is not distinct from (c.data->>'avatarId')
  order by v.version desc limit 1
) learned on true`;
