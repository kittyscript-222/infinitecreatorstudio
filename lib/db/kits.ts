import { sql } from "drizzle-orm";
import { z } from "zod";
import { designSchema } from "../design";
import { scopedDb } from "./scoped";

export const kitSchema = z
  .object({
    design: designSchema,
    reader: z.string().trim().max(240),
    voice: z.string().trim().max(800),
  })
  .nullable();
type Kit = z.infer<typeof kitSchema>;
export function accountKits(user: string, workspace: string, account?: string) {
  const { run } = scopedDb(user, workspace);
  return {
    read: async () => {
      if (!account) return { revision: 0, kit: null };
      return run(async (tx) => {
        const [row] = (
          await tx.execute<{ kit: Kit; revision: number }>(
            sql`select kit,revision from account_kits where workspace_id=${workspace} and brand=${account}`,
          )
        ).rows;
        return {
          revision: row?.revision ?? 0,
          kit: kitSchema.parse(
            row?.kit && "design" in row.kit ? row.kit : null,
          ),
        };
      });
    },
    save: (input: unknown, revision: number) =>
      run(async (tx, role) => {
        if (role === "member" || !account) throw Error("Select an account");
        const value = JSON.stringify(kitSchema.parse(input) ?? {});
        z.number().int().nonnegative().parse(revision);
        const result = await tx.execute<{ revision: number }>(
          revision === 0
            ? sql`insert into account_kits(workspace_id,brand,kit) values(${workspace},${account},${value}::jsonb) on conflict do nothing returning revision`
            : sql`update account_kits set kit=${value}::jsonb,revision=revision+1 where workspace_id=${workspace} and brand=${account} and revision=${revision} returning revision`,
        );
        return result.rows[0]?.revision ?? null;
      }),
  };
}
