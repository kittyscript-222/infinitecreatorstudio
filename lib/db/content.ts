import { and, desc, eq, lt, sql } from "drizzle-orm";
import { scopedDb } from "./scoped";
import { pieces, history, credits, jobs, profiles } from "./schema";
import {
  check,
  draftSchema,
  editable,
  type Kind,
  type Draft,
} from "../ai/model";
import { costs } from "../credits";
import { z } from "zod";
const starter = () =>
  z.coerce
    .number()
    .int()
    .min(0)
    .max(1000)
    .catch(0)
    .parse(process.env.STUDIO_TRIAL_CREDITS);
export function content(user: string, id: string) {
  const { run } = scopedDb(user, id);
  const owned = eq(pieces.workspaceId, id),
    visible = and(owned, eq(pieces.archived, false));
  const byId = (key: string) => and(visible, eq(pieces.id, key));
  const creditTotal = sql<number>`coalesce(sum(${credits.amount}),0)::int`;
  return {
    list: (kind?: Kind, limit = 50) =>
      run((tx) =>
        tx
          .select()
          .from(pieces)
          .where(and(visible, kind ? eq(pieces.kind, kind) : undefined))
          .orderBy(desc(pieces.createdAt))
          .limit(limit),
      ),
    item: (key: string) =>
      run(async (tx) => (await tx.select().from(pieces).where(byId(key)))[0]),
    versions: (key: string) =>
      run((tx) =>
        tx
          .select()
          .from(history)
          .where(and(eq(history.workspaceId, id), eq(history.pieceId, key)))
          .orderBy(desc(history.version))
          .limit(20),
      ),
    examples: () =>
      run((tx) =>
        tx
          .select({ copy: history.data })
          .from(history)
          .innerJoin(pieces, eq(history.pieceId, pieces.id))
          .where(
            and(visible, eq(history.workspaceId, id), eq(history.learn, true)),
          )
          .orderBy(desc(history.createdAt))
          .limit(3),
      ),
    reset: () =>
      run((tx) =>
        tx
          .update(history)
          .set({ learn: false })
          .where(eq(history.workspaceId, id))
          .returning({ id: history.id }),
      ),
    ledger: () =>
      run(async (tx) => {
        const [total] = await tx
          .select({ balance: creditTotal, count: sql<number>`count(*)::int` })
          .from(credits)
          .where(eq(credits.workspaceId, id));
        return {
          balance: total.count ? total.balance : starter(),
          events: await tx
            .select()
            .from(credits)
            .where(eq(credits.workspaceId, id))
            .orderBy(desc(credits.createdAt))
            .limit(50),
        };
      }),
    reserve: (key: string, action: Kind | "reply", paid: boolean) =>
      run(async (tx) => {
        await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("update");
        const expired = await tx
          .update(jobs)
          .set({ state: "expired" })
          .where(
            and(
              eq(jobs.workspaceId, id),
              eq(jobs.state, "pending"),
              lt(jobs.createdAt, new Date(Date.now() - 180000)),
            ),
          )
          .returning();
        for (const j of expired)
          if (j.cost)
            await tx.insert(credits).values({
              workspaceId: id,
              job: j.key,
              kind: "refund",
              amount: j.cost,
            });
        const [old] = await tx
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, id), eq(jobs.key, key)));
        if (old)
          return old.state === "done"
            ? { result: old.result![0] }
            : { error: "This request already ran. Start a new draft." };
        const cost = paid ? costs[action] : 0;
        if (cost) {
          if (
            process.env.BILLING_REQUIRED === "true" &&
            !(
              await tx.execute(
                sql`select from accounts_billing where workspace_id=${id} and status in ('active','trialing') and valid_until>now()`,
              )
            ).rowCount
          )
            return {
              error: "Choose an active plan to use AI. Templates are free.",
            };
          await tx
            .insert(credits)
            .values({
              workspaceId: id,
              job: key,
              kind: "grant",
              amount: starter(),
            })
            .onConflictDoNothing();
          const [total] = await tx
            .select({ balance: creditTotal })
            .from(credits)
            .where(eq(credits.workspaceId, id));
          if (total.balance < cost)
            return {
              error: "Insufficient credits. Use a free template instead.",
            };
          await tx.insert(credits).values({
            workspaceId: id,
            job: key,
            kind: "spend",
            amount: -cost,
          });
        }
        await tx
          .insert(jobs)
          .values({ workspaceId: id, key, action, cost, state: "pending" });
        return { ready: true };
      }),
    finishReply: (key: string, message: string) =>
      run(async (tx) => {
        const updated = await tx
          .update(jobs)
          .set({ state: "done", result: [message] })
          .where(
            and(
              eq(jobs.workspaceId, id),
              eq(jobs.key, key),
              eq(jobs.action, "reply"),
              eq(jobs.state, "pending"),
            ),
          )
          .returning({ id: jobs.id });
        return updated.length === 1;
      }),
    finish: (key: string, d?: Draft) =>
      run(async (tx) => {
        const [job] = await tx
          .select()
          .from(jobs)
          .where(
            and(
              eq(jobs.workspaceId, id),
              eq(jobs.key, key),
              eq(jobs.state, "pending"),
            ),
          )
          .for("update");
        if (!job) return;
        if (!d) {
          if (job.cost)
            await tx.insert(credits).values({
              workspaceId: id,
              job: key,
              kind: "refund",
              amount: job.cost,
            });
          await tx
            .update(jobs)
            .set({ state: "dead_letter" })
            .where(eq(jobs.id, job.id));
          return;
        }
        draftSchema.parse(d);
        if (check(d) || d.kind !== job.action) throw Error("Invalid content");
        const [row] = await tx
          .insert(pieces)
          .values({
            workspaceId: id,
            kind: d.kind,
            title: d.lines[0],
            intent: d.intent,
            data: d,
          })
          .returning();
        await tx
          .insert(history)
          .values({ workspaceId: id, pieceId: row.id, version: 1, data: d });
        await tx
          .update(jobs)
          .set({ state: "done", result: [row.id] })
          .where(eq(jobs.id, job.id));
        return row.id;
      }),
    edit: (key: string, version: number, input: unknown) =>
      run(async (tx) => {
        const [old] = await tx
          .select()
          .from(pieces)
          .where(byId(key))
          .for("update");
        if (!old || old.version !== version)
          return {
            error:
              "This draft changed in another tab. Copy your changes and reload.",
          };
        const data = { ...old.data, ...editable.parse(input) };
        const error = check(data);
        if (error) return { error };
        const [p] = await tx
          .select({ learn: profiles.learnEdits })
          .from(profiles)
          .where(eq(profiles.workspaceId, id));
        const learn =
          p.learn &&
          (old.data.caption !== data.caption ||
            old.data.lines.join("\n") !== data.lines.join("\n"));
        await tx.insert(history).values({
          workspaceId: id,
          pieceId: key,
          version: version + 1,
          data,
          learn,
        });
        await tx
          .update(pieces)
          .set({
            version: version + 1,
            data,
            title: data.lines[0],
            scheduledFor: null,
            zone: null,
          })
          .where(byId(key));
        return { version: version + 1 };
      }),
  };
}
