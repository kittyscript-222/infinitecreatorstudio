import { sql } from "drizzle-orm";
import { scopedDb, type Tx } from "./scoped";
import {
  writingRules,
  ruleIssue,
  type Rules,
  type Copy,
  type CheckResult,
} from "../writing-rules";
import type { Draft } from "../ai/model";

const brandKey = (account?: string) => account ?? "all";
export async function readRules(tx: Tx, workspace: string, account?: string) {
  const result = await tx.execute<{ revision: number; rules: unknown }>(sql`
 select revision,rules from writing_rules where workspace_id=${workspace} and brand=${brandKey(account)}`);
  const row = result.rows[0];
  return {
    revision: row?.revision ?? 0,
    rules: writingRules.parse(row?.rules ?? {}),
  };
}
export async function submissionIssue(
  tx: Tx,
  workspace: string,
  d: Draft,
  connection?: string,
) {
  if (!["reel", "carousel"].includes(d.kind)) return "";
  const current = await readRules(tx, workspace, d.brandId);
  const issue = ruleIssue(d, current.rules);
  if (issue || !connection || d.brandId === connection) return issue;
  return ruleIssue(d, (await readRules(tx, workspace, connection)).rules);
}
export type Audit = CheckResult & { brand?: string; revision: number };
export async function recordCheck(
  tx: Tx,
  workspace: string,
  key: string,
  kind: string,
  audit: Audit,
) {
  await tx.execute(sql`insert into draft_checks(workspace_id,request_id,brand,kind,revision,result,reason)
 values(${workspace},${key},${brandKey(audit.brand)},${kind},${audit.revision},${audit.result},${audit.reason})`);
}
export type Example = {
  ai?: boolean;
  personalized?: boolean;
  alternatives?: string[];
  elapsed?: number;
  id: string;
  review: string;
  original: Copy;
  latest: Copy;
  rounds: number;
  recent: boolean;
};
export type Outcome = CheckResult & {
  recent: boolean;
  count: number;
  revision: number;
};
export function quality(user: string, workspace: string, account?: string) {
  const { run } = scopedDb(user, workspace);
  const brand = brandKey(account);
  return {
    read: () => run((tx) => readRules(tx, workspace, account)),
    save: (rules: Rules, revision: number) =>
      run(async (tx, role) => {
        if (role === "member") return false;
        const value = JSON.stringify(writingRules.parse(rules));
        const changed =
          revision === 0
            ? await tx.execute(sql`insert into writing_rules(workspace_id,brand,rules)
     values(${workspace},${brand},${value}::jsonb) on conflict do nothing`)
            : await tx.execute(
                sql`update writing_rules set rules=${value}::jsonb,revision=revision+1 where workspace_id=${workspace} and brand=${brand} and revision=${revision}`,
              );
        return changed.rowCount === 1;
      }),
    report: () =>
      run(async (tx, role) => {
        if (role === "member") return { examples: [], outcomes: [] };
        const outcomes = (
          await tx.execute<Outcome>(sql`
       select checked_at>=now()-interval '30 days' as recent,result,reason,revision,count(*)::int as count
       from draft_checks where workspace_id=${workspace} and brand=${brand} and checked_at>=now()-interval '60 days'
       group by 1,2,3,4`)
        ).rows;
        // Never send whole draft JSON (offer IDs, links and source context) to the report.
        const copy = (data: ReturnType<typeof sql>) =>
          sql`jsonb_build_object('kind',c.kind,'intent',c.intent,'lines',${data}->'lines','caption',${data}->>'caption','variants','[]'::jsonb)`;
        const examples = (
          await tx.execute<Example>(sql`
     with recent as (
      select * from content_pieces where workspace_id=${workspace} and not archived
      and kind in ('carousel','reel') and (data->>'brandId') is not distinct from ${account ?? null}::text
      and created_at>=now()-interval '60 days'
      order by created_at desc,id limit 100
     )
     select c.id,c.review,h.data->>'source'='Anthropic' as ai,h.data ? 'dnaRevision' as personalized,
      case when c.data->>'avatarId' is null and h.data->>'avatarId' is null and jsonb_typeof(c.data->'variants')='array' then c.data->'variants' else '[]'::jsonb end as alternatives,
      (select round(coalesce(sum(extract(epoch from (v.created_at-prev.created_at))) filter(where v.created_at-prev.created_at<=interval '15 minutes' and
       (v.data->'lines'<>prev.data->'lines' or v.data->>'caption'<>prev.data->>'caption')),0))::int from piece_versions v join piece_versions prev
       on prev.workspace_id=v.workspace_id and prev.piece_id=v.piece_id and prev.version=v.version-1
       where v.workspace_id=c.workspace_id and v.piece_id=c.id) as elapsed,
      c.created_at>=now()-interval '30 days' as recent,
      ${copy(sql`h.data`)} as original,${copy(sql`c.data`)} as latest,
      (select count(*)::int from piece_versions v join piece_versions prev
       on prev.workspace_id=v.workspace_id and prev.piece_id=v.piece_id and prev.version=v.version-1
       where v.workspace_id=c.workspace_id and v.piece_id=c.id and
        (v.data->'lines'<>prev.data->'lines' or v.data->>'caption'<>prev.data->>'caption')) as rounds
     from recent c join piece_versions h on h.workspace_id=c.workspace_id and h.piece_id=c.id and h.version=1
     where jsonb_typeof(c.data->'lines')='array' and jsonb_typeof(h.data->'lines')='array'
       and jsonb_typeof(c.data->'caption')='string' and jsonb_typeof(h.data->'caption')='string'
     order by c.created_at desc,c.id`)
        ).rows;
        return { examples, outcomes };
      }),
  };
}
