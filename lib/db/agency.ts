import { sql } from "drizzle-orm";
import { scopedDb } from "./scoped";
import type { Load } from "../agency";

export async function productionLoad(
  user: string,
  workspace: string,
  profiles: string[],
  now: Date,
) {
  if (!profiles.length) return [];
  const start = now.toISOString(),
    end = new Date(now.getTime() + 7 * 86400000).toISOString();
  return scopedDb(user, workspace).run(async (tx, role) => {
    if (role === "member") throw Error("Manager required");
    return (
      await tx.execute<Load & { profile: string }>(sql`
      select data->>'brandId' as profile,
        (array_agg(jsonb_build_object('id',id,'title',title,'at',scheduled_for,'stage',review)
          order by scheduled_for, id)
          filter(where review<>'approved' and scheduled_for>=${start} and scheduled_for<${end}))[1] as deadline,
        count(*) filter(where review='draft')::int as drafts,
        count(*) filter(where review='changes')::int as changes,
        count(*) filter(where review='review')::int as review,
        count(*) filter(where review='approved' and scheduled_for is null)::int as ready,
        count(*) filter(where review='approved' and scheduled_for>=${start} and scheduled_for<${end})::int as scheduled,
        count(*) filter(where review<>'approved' and scheduled_for>=${start} and scheduled_for<${end})::int as pending
      from content_pieces
      where workspace_id=${workspace} and not archived and kind in ('carousel','reel')
        and data->>'brandId' in (${sql.join(
          profiles.map((id) => sql`${id}`),
          sql`,`,
        )})
      group by data->>'brandId'
    `)
    ).rows;
  });
}
