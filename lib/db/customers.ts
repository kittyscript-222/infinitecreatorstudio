import { and, eq, asc, sql } from "drizzle-orm";
import { z } from "zod";
import { customerInput } from "../customers";
import { scopedDb } from "./scoped";
import { customers, offers } from "./schema";

export function customerProfiles(user: string, workspace: string) {
  const { run } = scopedDb(user, workspace),
    scope = eq(customers.workspaceId, workspace);
  return {
    list: (includeArchived = false) =>
      run((tx, role) =>
        tx
          .select()
          .from(customers)
          .where(
            and(
              scope,
              includeArchived && role !== "member"
                ? undefined
                : eq(customers.archived, false),
            ),
          )
          .orderBy(asc(customers.name)),
      ),
    get: (id: string) =>
      run(
        async (tx) =>
          (
            await tx
              .select()
              .from(customers)
              .where(
                and(
                  scope,
                  eq(customers.id, z.uuid().parse(id)),
                  eq(customers.archived, false),
                ),
              )
          )[0],
      ),
    save: (value: unknown) =>
      run(async (tx, role) => {
        if (role === "member") throw Error("Manager required");
        const { id, revision, name, answers } = customerInput.parse(value);
        if (!id) {
          const [row] = await tx
            .insert(customers)
            .values({ workspaceId: workspace, name, answers })
            .returning();
          return row;
        }
        const [row] = await tx
          .update(customers)
          .set({ name, answers, revision: revision + 1 })
          .where(
            and(
              scope,
              eq(customers.id, id),
              eq(customers.revision, revision),
              eq(customers.archived, false),
            ),
          )
          .returning();
        return row ?? null;
      }),
    archive: (id: string, version: number, archived: boolean) =>
      run(async (tx, role) => {
        if (role === "member") throw Error("Manager required");
        const where = and(
          scope,
          eq(customers.id, z.uuid().parse(id)),
          eq(customers.revision, z.int().positive().parse(version)),
          eq(customers.archived, !z.boolean().parse(archived)),
        );
        const [row] = await tx
          .select({ id: customers.id })
          .from(customers)
          .where(where)
          .for("update");
        if (!row) return "changed";
        if (
          archived &&
          (
            await tx
              .select({ id: offers.id })
              .from(offers)
              .where(
                and(
                  eq(offers.workspaceId, workspace),
                  eq(offers.archived, false),
                  eq(offers.avatarId, id),
                ),
              )
              .limit(1)
          ).length
        )
          return "linked";
        await tx
          .update(customers)
          .set({ archived, revision: sql`revision+1` })
          .where(where);
        return "done";
      }),
  };
}
