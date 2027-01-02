import { learnedCopy } from "./learned-copy";
import type { CopyEdit } from "../creative-memory";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Activity } from "../director-plan";
import { records, storedBrain } from "../intelligence";
import { scopedDb, type Tx } from "./scoped";
import { limits } from "./tier";

// Reserved keys cannot collide with connected UUIDs or manual: handles.
// Reuse the manager-only, revisioned account kit store without changing design kits.
function recordsFor(
  run: ReturnType<typeof scopedDb>["run"],
  id: string,
  account?: string,
) {
  const key = (kind: keyof typeof records) =>
    "studio/" + kind + "/" + (account ?? "all");
  function table<K extends keyof typeof records>(kind: K, brand = key(kind)) {
    type Value = z.output<(typeof records)[K]>;
    const parse = (input: unknown) => records[kind].parse(input) as Value;
    return {
      read: () =>
        run(async (tx, role) => {
          if (role === "member") return { value: null, revision: 0 };
          const row = (
            await tx.execute<{ kit: { value: unknown }; revision: number }>(
              sql`select kit,revision from account_kits where workspace_id=${id} and brand=${brand}`,
            )
          ).rows[0];
          return {
            value: row
              ? kind === "brain"
                ? (storedBrain.parse(row.kit.value) as Value)
                : parse(row.kit.value)
              : null,
            revision: row?.revision ?? 0,
          };
        }),
      save: (value: Value, revision: number) =>
        run(async (tx, role) => {
          if (role === "member") return false;
          const access = await limits(tx, id);
          if (
            kind === "costs"
              ? !access.portal
              : kind !== "forecastLog" &&
                kind !== "taste" &&
                kind !== "files" &&
                kind !== "brain" &&
                kind !== "dna" &&
                kind !== "postingGoals" &&
                kind !== "decisions" &&
                !access.automatic
          )
            return false;
          z.number().int().nonnegative().parse(revision);
          const data = JSON.stringify({ value: parse(value) });
          if (Buffer.byteLength(data) > 42000) return false;

          const changed = await tx.execute(
            revision
              ? sql`update account_kits set kit=${data}::jsonb,revision=revision+1 where workspace_id=${id} and brand=${brand} and revision=${revision} returning revision`
              : sql`insert into account_kits(workspace_id,brand,kit) values(${id},${brand},${data}::jsonb) on conflict do nothing returning revision`,
          );
          return changed.rows.length === 1;
        }),
    };
  }
  return table;
}

// Allow a Guide import to share the Brand Voice and customer transaction.
export function brainInTransaction(
  tx: Tx,
  role: string,
  id: string,
  account?: string,
) {
  return recordsFor((fn) => fn(tx, role), id, account)("brain");
}
export function intelligence(user: string, id: string, account?: string) {
  const { run } = scopedDb(user, id);
  const table = recordsFor(run, id, account);
  return {
    forecastLog: table("forecastLog"),
    taste: table("taste"),
    dna: table("dna"),
    files: table("files"),
    openings: (since?: string, withSteps = false) =>
      run(async (tx, role) => {
        if (role === "member") return [];
        // Count each piece once. Compare the latest saved wording against its first draft.
        return (
          await tx.execute<
            CopyEdit & {
              before: string;
              after: string;
              steps?: {
                version: number;
                opening: string;
                captionWords: number;
              }[];
            }
          >(sql`
select c.id,c.kind,
${
  withSteps
    ? sql`(select coalesce(jsonb_agg(jsonb_build_object('version',snap.version,'opening',snap.data->'lines'->>0,'captionWords',cardinality(regexp_split_to_array(trim(snap.data->>'caption'),'[[:space:]]+'))) order by snap.version),'[]') from
 (select v.version,v.data from piece_versions v where v.workspace_id=c.workspace_id and v.piece_id=c.id and v.learn and v.data->>'avatarId' is null and (v.data->>'brandId') is not distinct from (c.data->>'brandId') order by v.version desc limit 20) snap) as steps,`
    : sql``
}
h.data->'lines' as original,c.data->'lines' as revised,
h.data->>'caption' as "captionBefore", c.data->>'caption' as "captionAfter", h.data->'lines'->>0 as "before",c.data->'lines'->>0 as "after"
from content_pieces c join piece_versions h on h.piece_id=c.id and h.workspace_id=c.workspace_id and h.version=1
${learnedCopy}
where c.workspace_id=${id} and not c.archived and c.kind in ('carousel','reel') and c.review <> 'changes'
and h.created_at >= coalesce(${since ?? null}::timestamptz,'-infinity') and h.data->>'avatarId' is null and (h.data->>'brandId') is not distinct from (c.data->>'brandId') and c.data->>'avatarId' is null and
(c.data->>'brandId') is not distinct from ${account ?? null}::text
order by learned.created_at desc,c.id limit 40`)
        ).rows;
      }),
    postingGoals: table("postingGoals"),
    decisions: table("decisions"),
    activity: () =>
      run(async (tx, role) => {
        if (role === "member") return { zone: "UTC", items: [] };
        const zone = (
          await tx.execute<{ timezone: string }>(
            sql`select timezone from workspaces where id=${id}`,
          )
        ).rows[0].timezone;
        const items = (
          await tx.execute<
            Omit<Activity, "scheduled"> & { scheduled: string | null }
          >(sql`
        select id,title,kind,intent,review,scheduled_for as scheduled,
          data->>'topic' as topic,data->'director'->>'key' as key,data->'director'->>'date' as day
        from content_pieces
        where workspace_id=${id} and not archived and kind in ('carousel','reel')
          and (data->>'brandId') is not distinct from ${account ?? null}::text
          and (scheduled_for between now()-interval '2 days' and now()+interval '8 days'
            or (created_at >= now()-interval '30 days' and (review in ('approved','changes') or data ? 'director')))
        order by created_at desc,id`)
        ).rows;
        return {
          zone,
          items: items.map((a) => ({
            ...a,
            scheduled: a.scheduled ? new Date(a.scheduled) : null,
          })),
        };
      }),
    brain: table("brain"),
    watch: table("watch"),
    costs: table("costs"),
    // Bind outcomes to the immutable post across both profile and all-account views.
    outcome: (post: string) =>
      table("outcomes", "studio/outcomes/" + z.uuid().parse(post)),
    outcomesFor: (posts: string[]) =>
      run(async (tx, role) => {
        const revisions = new Map<string, number>();
        const value: z.infer<typeof records.outcomes> = {};
        if (role === "member" || !posts.length) return { value, revisions };
        const prefix = "studio/outcomes/";
        const rows = await tx.execute<{
          brand: string;
          kit: { value: unknown };
          revision: number;
        }>(
          sql`select brand,kit,revision from account_kits where workspace_id=${id} and brand in (${sql.join(
            posts.map((post) => sql`${prefix + post}`),
            sql`,`,
          )})`,
        );
        for (const row of rows.rows) {
          const post = row.brand.slice(prefix.length);
          const result = records.outcomes.parse(row.kit.value)[post];
          if (result) value[post] = result;
          revisions.set(post, row.revision);
        }
        return { value, revisions };
      }),
  };
}

export async function agencyMargins(
  user: string,
  workspace: string,
  profiles: string[],
  month: string,
) {
  if (!profiles.length)
    return new Map<string, z.infer<typeof records.costs>[number]>();
  return scopedDb(user, workspace).run(async (tx, role) => {
    const map = new Map<string, z.infer<typeof records.costs>[number]>();
    if (role === "member" || !(await limits(tx, workspace)).portal) return map;
    const prefix = "studio/costs/";
    const rows = await tx.execute<{ brand: string; kit: { value: unknown } }>(
      sql`select brand,kit from account_kits where workspace_id=${workspace} and brand in (${sql.join(
        profiles.map((id) => sql`${prefix + id}`),
        sql`,`,
      )})`,
    );
    for (const row of rows.rows) {
      const value = records.costs
        .parse(row.kit.value)
        .find((c) => c.month === month);
      if (value) map.set(row.brand.slice(prefix.length), value);
    }
    return map;
  });
}
