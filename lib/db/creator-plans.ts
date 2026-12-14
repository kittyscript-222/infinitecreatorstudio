import { sql } from "drizzle-orm";
import { z } from "zod";
import { scopedDb } from "./scoped";
import { planSchema, type Week } from "../week";

const revision = z.object({
  id: z.uuid(),
  revision: z.number().int().positive(),
});
const input = revision.partial({ revision: true }).extend({
  name: z.string().trim().min(1).max(100),
  goal: z.string().trim().max(240),
  plan: planSchema,
});
export type Campaign = {
  id: string;
  name: string;
  goal: string;
  revision: number;
  plan: Week;
};
export function campaigns(user: string, workspace: string, account?: string) {
  const { run } = scopedDb(user, workspace);
  const brand = account || "all";
  const scope = sql`workspace_id=${workspace} and author=${user} and brand=${brand}`;
  return {
    list: () =>
      run(
        async (tx) =>
          (
            await tx.execute<Campaign>(
              sql`select id,name,goal,revision,plan from creator_plans where ${scope} order by updated_at desc,id limit 50`,
            )
          ).rows,
      ),
    save: (value: unknown) =>
      run(async (tx) => {
        const { id, name, goal, plan, revision } = input.parse(value);
        const data = JSON.stringify(plan);
        if (!revision) {
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${workspace}),hashtext(${user + brand}))`,
          );
        }
        const rows = await tx.execute<{ revision: number }>(
          revision
            ? sql`update creator_plans set name=${name},goal=${goal},plan=${data}::jsonb,updated_at=now(),revision=revision+1 where ${scope} and id=${id} and revision=${revision} returning revision`
            : sql`insert into creator_plans(id,workspace_id,author,brand,name,goal,plan)
 select ${id}::uuid,${workspace}::uuid,${user}::uuid,${brand},${name},${goal},${data}::jsonb
 where (select count(*) from creator_plans where ${scope})<50 on conflict do nothing returning revision`,
        );
        return rows.rows[0]?.revision;
      }),
    remove: (value: unknown) =>
      run(async (tx) => {
        const v = revision.parse(value);
        return !!(
          await tx.execute(
            sql`delete from creator_plans where ${scope} and id=${v.id} and revision=${v.revision}`,
          )
        ).rowCount;
      }),
  };
}
