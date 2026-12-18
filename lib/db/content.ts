import { readRules, recordCheck, type Audit } from "./quality";
import { ruleIssue, QualityBlock } from "../writing-rules";
import { learnedCopy } from "./learned-copy";
import { subscription } from "./tier";
import { designSchema, type Design } from "../design";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { scopedDb } from "./scoped";
import {
  pieces,
  history,
  credits,
  jobs,
  profiles,
  customers,
  images,
  designs,
} from "./schema";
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
  // Only the transaction that moves pending jobs to expired can refund them.
  // This also recovers stranded holds if no subsequent generation is requested.
  async function reconcile(tx: Parameters<Parameters<typeof run>[0]>[0]) {
    const expired = await tx
      .update(jobs)
      .set({ state: "expired" })
      .where(
        and(
          eq(jobs.workspaceId, id),
          eq(jobs.state, "pending"),
          lt(jobs.createdAt, sql`now() - interval '3 minutes'`),
        ),
      )
      .returning({ key: jobs.key, cost: jobs.cost });
    for (const j of expired)
      if (j.cost)
        await tx.insert(credits).values({
          workspaceId: id,
          job: j.key,
          kind: "refund",
          amount: j.cost,
        });
  }
  return {
    list: (kind?: Kind, limit = 50, account?: string) =>
      run((tx) =>
        tx
          .select()
          .from(pieces)
          .where(
            and(
              visible,
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
              kind ? eq(pieces.kind, kind) : undefined,
            ),
          )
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
    examples: (
      account?: string,
      avatarId?: string | null,
      since?: string,
      format?: Kind,
    ) =>
      run(
        async (tx) =>
          // Only the latest wording of each distinct piece can be an example.
          // Layout-only saves retain it, while a reset or a rewrite invalidates it.
          (
            await tx.execute<{ copy: Draft }>(sql`
          select c.data as copy from content_pieces c
          ${learnedCopy}
          where c.workspace_id=${id} and not c.archived and c.review <> 'changes'
            and c.created_at >= coalesce(${since ?? null}::timestamptz,'-infinity')
            and (c.data->>'brandId') is not distinct from ${account ?? null}::text
            and (c.data->>'avatarId') is not distinct from ${avatarId ?? null}::text
            ${format ? sql`and c.kind=${format}` : sql``}
          order by learned.created_at desc,c.id limit 3`)
          ).rows,
      ),
    reset: () =>
      run((tx) =>
        tx
          .update(history)
          .set({ learn: false })
          .where(eq(history.workspaceId, id))
          .returning({ id: history.id }),
      ),
    generationStatus: (key: string, kind: Kind) =>
      run(async (tx) => {
        await reconcile(tx);
        const [job] = await tx
          .select({ state: jobs.state, result: jobs.result })
          .from(jobs)
          .where(
            and(
              eq(jobs.workspaceId, id),
              eq(jobs.key, key),
              eq(jobs.action, kind),
            ),
          );
        if (!job) return { state: "unknown" } as const;
        if (job.state !== "done")
          return {
            state: job.state === "pending" ? "pending" : "failed",
          } as const;
        const result = job.result?.[0];
        if (result) {
          const [row] = await tx
            .select({ id: pieces.id })
            .from(pieces)
            .where(and(byId(result), eq(pieces.kind, kind)));
          if (row) return { state: "done", result: row.id } as const;
        }
        return { state: "unavailable" } as const;
      }),
    balance: () =>
      run(async (tx) => {
        const [row] = await tx
          .select({ amount: creditTotal, count: sql<number>`count(*)::int` })
          .from(credits)
          .where(eq(credits.workspaceId, id));
        return row.count ? row.amount : starter();
      }),
    ledger: () =>
      run(async (tx) => {
        await reconcile(tx);
        const [total] = await tx
          .select({
            balance: creditTotal,
            count: sql<number>`count(*)::int`,
            held: sql<number>`(select coalesce(sum(cost),0)::int from generation_jobs where workspace_id=${id} and state='pending')`,
          })
          .from(credits)
          .where(eq(credits.workspaceId, id));
        return {
          balance: total.count ? total.balance : starter(),
          held: total.held,
          events: await tx
            .select()
            .from(credits)
            .where(eq(credits.workspaceId, id))
            .orderBy(desc(credits.createdAt))
            .limit(50),
        };
      }),
    reserve: (
      key: string,
      action: Kind | "reply" | "design" | "newsletter",
      paid: boolean,
    ) =>
      run(async (tx) => {
        await tx
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("update");
        await reconcile(tx);
        const [old] = await tx
          .select()
          .from(jobs)
          .where(and(eq(jobs.workspaceId, id), eq(jobs.key, key)));
        const cost = paid ? costs[action] : 0;
        if (old) {
          if (old.action !== action || old.cost !== cost)
            return { error: "That request was for a different action." };
          if (old.state === "pending")
            return { error: "This request is still running.", pending: true };
          return old.state === "done" && old.result?.[0]
            ? { result: old.result[0] }
            : { error: "This request already ran. Start a new draft." };
        }
        if (cost) {
          if (
            process.env.BILLING_REQUIRED === "true" &&
            !(await subscription(tx, id)).tier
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
    finishDesign: (key: string, design: Design) =>
      run(async (tx) => {
        const [saved] = await tx
          .insert(designs)
          .values({
            ...designSchema.parse(design),
            workspaceId: id,
            active: false,
          })
          .returning({ id: designs.id });
        const [updated] = await tx
          .update(jobs)
          .set({ state: "done", result: [saved.id] })
          .where(
            and(
              eq(jobs.workspaceId, id),
              eq(jobs.key, key),
              eq(jobs.action, "design"),
              eq(jobs.state, "pending"),
            ),
          )
          .returning({ id: jobs.id });
        if (!updated) throw Error("Design request expired");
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
    finish: (key: string, d?: Draft, audit?: Audit) =>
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
        if (
          audit &&
          job.cost &&
          (job.action === "reel" || job.action === "carousel")
        )
          await recordCheck(tx, id, key, job.action, audit);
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
        if (d.kind === "reel" || d.kind === "carousel") {
          const current = await readRules(tx, id, d.brandId);
          const blocked = ruleIssue(d, current.rules, !!job.cost);
          if (blocked) throw new QualityBlock(blocked);
        }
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
    edit: (
      key: string,
      version: number,
      input: unknown,
      expectedDate: Date | null,
      autosave = false,
    ) =>
      run(async (tx) => {
        // Use the same lock order as library removal to avoid losing a
        // newly selected background between validation and saving the draft.
        const [p] = await tx
          .select({ learn: profiles.learnEdits, reader: profiles.audienceName })
          .from(profiles)
          .where(eq(profiles.workspaceId, id))
          .for("share");
        const [old] = await tx
          .select()
          .from(pieces)
          .where(byId(key))
          .for("update");
        if (!old)
          return {
            error:
              "This draft is no longer available. Keep a copy of your changes before leaving.",
          };
        if (
          old.version !== version ||
          old.scheduledFor?.getTime() !== expectedDate?.getTime()
        )
          return {
            error: "This draft changed in another tab.",
            latest: {
              version: old.version,
              data: old.data,
              scheduledFor: old.scheduledFor,
            },
          };
        if (autosave && (old.review !== "draft" || old.scheduledFor))
          return {
            error:
              "Automatic save paused. Check review status and planned date before saving.",
          };
        const changes = editable
          .extend({ avatarId: z.uuid().nullable().optional() })
          .safeParse(input);
        if (!changes.success)
          return { error: "Check the slide or beat text, caption and style." };
        // Restoring an older version without custom cuts restores automatic timing.
        const data = {
          ...old.data,
          ...changes.data,
          cuts: changes.data.cuts ?? null,
        };
        if (data.avatarId !== old.data.avatarId) {
          if (data.avatarId) {
            const [person] = await tx
              .select({ name: customers.name })
              .from(customers)
              .where(
                and(
                  eq(customers.workspaceId, id),
                  eq(customers.id, data.avatarId),
                  eq(customers.archived, false),
                ),
              );
            if (!person)
              return {
                error: "Choose an active customer profile before saving.",
              };
            data.reader = person.name;
          } else data.reader = p.reader || "";
        }
        const error = check(data);
        if (error) return { error };
        if (data.style.photo) {
          const [background] = await tx
            .select({ id: images.id })
            .from(images)
            .where(
              and(eq(images.id, data.style.photo), eq(images.workspaceId, id)),
            );
          if (!background || data.kind !== "carousel")
            return {
              error:
                "This background is no longer available. Choose another photo or a solid color.",
            };
        }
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
        return { version: version + 1, data };
      }),
  };
}
