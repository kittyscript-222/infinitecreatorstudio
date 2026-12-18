import { submissionIssue } from "./quality";
import { and, desc, eq, or, sql, count } from "drizzle-orm";
import { z } from "zod";
import { scopedDb } from "./scoped";
import {
  activity,
  profiles,
  pieces,
  users,
  history,
  images,
  offers,
  stageOfReview,
} from "./schema";
import { check, kinds, intents } from "../ai/model";
export { reviewLabels as labels } from "../work-links";
const command = z.object({
  id: z.uuid(),
  sequence: z.number().int().nonnegative(),
  action: z.enum([
    "submit",
    "approve",
    "changes",
    "reopen",
    "archive",
    "restore",
    "comment",
    "duplicate",
  ]),
  note: z.string().trim().max(1200).default(""),
});
export const calendarViews = {
  all: "All dates",
  undated: "Needs a date",
  upcoming: "Upcoming",
  past: "Past dates",
} as const;
export const filters = z.object({
  q: z.string().trim().max(120).catch(""),
  plan: z.enum(["undated", "upcoming", "past"]).optional().catch(undefined),
  reader: z.uuid().optional().catch(undefined),
  goal: z.enum(intents).optional().catch(undefined),
  kind: z.enum(kinds).optional().catch(undefined),
  state: z
    .enum([...stageOfReview.enumValues, "archived"])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().positive().max(100000).catch(1),
});
export function editorial(user: string, workspace: string) {
  const { run } = scopedDb(user, workspace);
  const scope = eq(pieces.workspaceId, workspace);
  const byId = (id: string) => and(scope, eq(pieces.id, id));
  return {
    adaptations: (id: string, brand?: string) =>
      run((tx) =>
        tx
          .select({
            id: pieces.id,
            title: pieces.title,
            kind: pieces.kind,
            review: pieces.review,
            scheduled: pieces.scheduledFor,
          })
          .from(pieces)
          .where(
            and(
              scope,
              eq(pieces.archived, false),
              sql`${pieces.data}->>'parentId'=${id}`,
              brand
                ? sql`${pieces.data}->>'brandId'=${brand}`
                : sql`${pieces.data}->>'brandId' is null`,
            ),
          )
          .orderBy(desc(pieces.updatedAt))
          .limit(20),
      ),
    byReader: (account?: string) =>
      run((tx) => {
        const reader = sql<string>`${pieces.data}->>'avatarId'`;
        return tx
          .select({ reader, goal: pieces.intent, total: count() })
          .from(pieces)
          .where(
            and(
              scope,
              eq(pieces.archived, false),
              sql`${reader} is not null`,
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
            ),
          )
          .groupBy(reader, pieces.intent);
      }),
    // Keep quick search light. Never return a draft body to the tool finder.
    findWork: (term: string, account?: string) =>
      run(async (tx) => {
        const needle = term.toLowerCase();
        const title = sql`strpos(lower(${pieces.title}),${needle})`;
        return tx
          .select({
            id: pieces.id,
            title: pieces.title,
            kind: pieces.kind,
            review: pieces.review,
            story: sql<boolean>`coalesce(${pieces.data}->>'story','false')='true'`,
          })
          .from(pieces)
          .where(
            and(
              scope,
              eq(pieces.archived, false),
              account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
              needle
                ? or(
                    sql`${title}>0`,
                    sql`strpos(lower(${pieces.data}->>'caption'),${needle})>0`,
                    sql`strpos(lower(${pieces.data}->>'topic'),${needle})>0`,
                  )
                : undefined,
            ),
          )
          .orderBy(
            ...(needle
              ? [
                  sql`case when ${title}=1 then 0 when ${title}>1 then 1 else 2 end`,
                ]
              : []),
            desc(pieces.updatedAt),
            desc(pieces.id),
          )
          .limit(needle ? 8 : 4);
      }),
    search: (input: unknown, account?: string) =>
      run(async (tx) => {
        const f = filters.parse(input),
          term = f.q.toLowerCase();
        if (f.state === "archived") f.plan = undefined;
        const where = and(
          scope,
          account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
          eq(pieces.archived, f.state === "archived"),
          f.kind && eq(pieces.kind, f.kind),
          f.reader ? sql`${pieces.data}->>'avatarId'=${f.reader}` : undefined,
          f.goal ? eq(pieces.intent, f.goal) : undefined,
          f.state && f.state !== "archived"
            ? eq(pieces.review, f.state)
            : undefined,
          term
            ? or(
                sql`strpos(lower(${pieces.title}),${term})>0`,
                sql`strpos(lower(${pieces.data}->>'caption'),${term})>0`,
                sql`strpos(lower(${pieces.data}->>'topic'),${term})>0`,
              )
            : undefined,
        );
        // Calculate counts against the same account, search and review filters
        // as the gallery. Ideas and trends are source material, not drafts.
        const dates = {
          undated: sql`${pieces.kind} in ('carousel','reel') and ${pieces.scheduledFor} is null`,
          upcoming: sql`${pieces.scheduledFor} > now()`,
          past: sql`${pieces.scheduledFor} <= now()`,
        };
        const [counts] = await tx
          .select({
            all: count(),
            undated:
              sql<number>`count(*) filter (where ${dates.undated})`.mapWith(
                Number,
              ),
            upcoming:
              sql<number>`count(*) filter (where ${dates.upcoming})`.mapWith(
                Number,
              ),
            past: sql<number>`count(*) filter (where ${dates.past})`.mapWith(
              Number,
            ),
          })
          .from(pieces)
          .where(where);
        const total = counts[f.plan ?? "all"];
        const pages = Math.max(1, Math.ceil(total / 20)),
          page = Math.min(pages, f.page);
        const rows = await tx
          .select({
            id: pieces.id,
            title: pieces.title,
            version: pieces.version,
            kind: pieces.kind,
            story: sql<boolean>`coalesce(${pieces.data}->>'story','false')='true'`,
            style: sql<
              import("../ai/model").Draft["style"]
            >`${pieces.data}->'style'`,
            avatarId: sql<string | null>`${pieces.data}->>'avatarId'`,
            offerId: sql<string | null>`${pieces.data}->>'offerId'`,
            platform: sql<string>`${pieces.data}->>'platform'`,
            intent: pieces.intent,
            review: pieces.review,
            scheduledFor: pieces.scheduledFor,
            scheduled: pieces.scheduledFor,
          })
          .from(pieces)
          .where(and(where, f.plan && dates[f.plan]))
          .orderBy(
            f.plan === "upcoming"
              ? pieces.scheduledFor
              : f.plan === "past"
                ? desc(pieces.scheduledFor)
                : desc(pieces.updatedAt),
            desc(pieces.id),
          )
          .limit(20)
          .offset((page - 1) * 20);
        return { rows, pages, total, counts, filter: { ...f, page } };
      }),
    detail: (id: string, before = 2147483647) =>
      run(async (tx) => {
        const [piece] = await tx.select().from(pieces).where(byId(id));
        if (!piece) return;
        const events = await tx
          .select({
            action: activity.action,
            sequence: activity.sequence,
            version: activity.version,
            time: activity.createdAt,
            note: activity.note,
            name: users.name,
            email: users.email,
          })
          .from(activity)
          .leftJoin(users, eq(activity.actor, users.id))
          .where(
            and(
              eq(activity.workspaceId, workspace),
              eq(activity.pieceId, id),
              sql`${activity.sequence}<${before}`,
            ),
          )
          .orderBy(desc(activity.sequence))
          .limit(21);
        const [prior] = await tx
          .select({ data: history.data })
          .from(history)
          .where(
            and(
              eq(history.pieceId, id),
              eq(history.workspaceId, workspace),
              eq(history.version, piece.version - 1),
            ),
          );
        return { piece, events, prior: prior?.data };
      }),
    act: (input: unknown) =>
      run(async (tx, role): Promise<{ error: string } | { id: string }> => {
        const parsed = command.safeParse(input);
        if (!parsed.success)
          return {
            error: "Check the action and keep feedback under 1,200 characters.",
          };
        const { id, sequence, note, action } = parsed.data;
        if (action === "approve" || action === "submit")
          await tx
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.workspaceId, workspace))
            .for("share");
        const [p] = await tx
          .select()
          .from(pieces)
          .where(byId(id))
          .for("update");
        if (!p || p.sequence !== sequence)
          return {
            error:
              "This item changed. Reload to see the latest activity before continuing.",
          };
        if (p.archived !== (action === "restore"))
          return { error: "This action is unavailable." };
        if ((action === "changes" || action === "comment") && !note)
          return { error: "Add a note before continuing." };
        const manager = role === "owner" || role === "admin";
        const allowed = {
          submit:
            ["carousel", "reel"].includes(p.kind) &&
            ["draft", "changes"].includes(p.review),
          approve: manager && p.review === "review",
          changes: manager && p.review === "review",
          reopen: manager && p.review !== "draft",
          archive: manager || p.review === "draft",
          restore: manager,
          comment: true,
          duplicate: true,
        };
        if (!allowed[action])
          return {
            error: "This action requires a different role or review stage.",
          };
        if (action === "approve" || action === "submit") {
          const issue =
            check(p.data) || (await submissionIssue(tx, workspace, p.data));
          if (issue) return { error: issue };
          if (
            p.data.style.photo &&
            !(
              await tx
                .select({ id: images.id })
                .from(images)
                .where(
                  and(
                    eq(images.workspaceId, workspace),
                    eq(images.id, p.data.style.photo),
                  ),
                )
            ).length
          )
            return {
              error: "Replace the missing background before submitting.",
            };
          if (
            p.data.offerId &&
            !(
              await tx
                .select({ id: offers.id })
                .from(offers)
                .where(
                  and(
                    eq(offers.workspaceId, workspace),
                    eq(offers.id, p.data.offerId),
                    eq(offers.archived, false),
                  ),
                )
            ).length
          )
            return { error: "Create a draft with an active offer." };
        }
        if (action === "duplicate") {
          const [copy] = await tx
            .insert(pieces)
            .values({
              workspaceId: workspace,
              data: { ...p.data, radarKey: undefined },
              kind: p.kind,
              title: p.title,
              intent: p.intent,
            })
            .returning();
          await tx.insert(history).values({
            workspaceId: workspace,
            pieceId: copy.id,
            version: 1,
            data: copy.data,
          });
          return { id: copy.id };
        }
        await tx.execute(
          sql`SELECT set_config('app.review_note',${note},true)`,
        );
        const review =
          action === "approve"
            ? "approved"
            : action === "submit"
              ? "review"
              : action === "changes"
                ? "changes"
                : action === "reopen"
                  ? "draft"
                  : p.review;
        await tx
          .update(pieces)
          .set({
            review,
            archived: action === "archive",
            ...(action === "changes" || action === "reopen"
              ? { scheduledFor: null, zone: null }
              : {}),
          })
          .where(byId(id));
        return { id };
      }),
  };
}
