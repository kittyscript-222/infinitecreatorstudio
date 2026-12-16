import { sql } from "drizzle-orm";
import { z } from "zod";
import { records } from "../intelligence";
import { scopedDb } from "./scoped";
import { limits } from "./tier";

// Reserved keys cannot collide with connected UUIDs or manual: handles.
// Reuse the manager-only, revisioned account kit store without changing design kits.
export function intelligence(user: string, id: string, account?: string) {
  const { run } = scopedDb(user, id);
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
            value: row ? parse(row.kit.value) : null,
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
              : kind !== "brain" && !access.automatic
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
  return {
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
