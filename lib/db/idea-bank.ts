import { relatedTerms } from "../idea-search";
import { or, and, desc, eq, sql, count } from "drizzle-orm";
import { z } from "zod";
import { platform, draftSchema, type Draft } from "../ai/model";
import { radarExample } from "../radar-topics";
import { themes } from "../themes";
import { scopedDb } from "./scoped";
import { pieces, history, profiles } from "./schema";

const groupName = z
  .string()
  .trim()
  .max(48)
  .regex(/^[^\p{Cc}]*$/u);
export const ideaFilters = z.object({
  group: groupName.catch(""),
  related: z.literal("1").optional().catch(undefined),
  q: z.string().trim().max(120).catch(""),
  channel: z.enum(platform).optional().catch(undefined),
  origin: z.enum(["radar", "studio"]).optional().catch(undefined),
});
export function ideaBank(user: string, workspace: string, account?: string) {
  const { run } = scopedDb(user, workspace);
  const scope = and(
    eq(pieces.workspaceId, workspace),
    eq(pieces.archived, false),
    account ? sql`${pieces.data}->>'brandId'=${account}` : undefined,
  );
  const ideas = and(scope, eq(pieces.kind, "idea"));
  const bank = and(ideas, sql`${pieces.data}->>'radarKey' is not null`);
  return {
    label: (pieceId: string, input: string, revision: number) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !Number.isSafeInteger(revision) ||
          revision < 0
        )
          return false;
        const key = "studio/idea/" + z.uuid().parse(pieceId);
        const data = JSON.stringify({ name: groupName.parse(input) });
        const [row] = await tx
          .select({ id: pieces.id })
          .from(pieces)
          .where(and(ideas, eq(pieces.id, pieceId)))
          .for("share");
        if (!row) return false;
        const changed = await tx.execute(
          revision
            ? sql`update account_kits set kit=${data}::jsonb,revision=revision+1 where workspace_id=${workspace} and brand=${key} and revision=${revision} returning revision`
            : sql`insert into account_kits(workspace_id,brand,kit) values(${workspace},${key},${data}::jsonb) on conflict do nothing returning revision`,
        );
        return changed.rows.length === 1;
      }),
    count: () =>
      run(
        async (tx) =>
          (await tx.select({ total: count() }).from(pieces).where(ideas))[0]
            .total,
      ),
    keys: () =>
      run(async (tx) =>
        (
          await tx
            .select({ key: sql<string>`${pieces.data}->>'radarKey'` })
            .from(pieces)
            .where(
              and(
                bank,
                account
                  ? undefined
                  : sql`(${pieces.data}->>'brandId' is null or ${pieces.data}->>'parentId' is not null)`,
              ),
            )
        ).map((r) => r.key),
      ),
    feed: (
      goal: Draft["intent"] | undefined,
      requested: number,
      input: unknown = {},
    ) =>
      run(async (tx) => {
        const { q, origin, channel, group, related } = ideaFilters.parse(input);
        const label = sql<string>`(select k.kit->>'name' from account_kits k where k.workspace_id=${workspace} and k.brand='studio/idea/'||${pieces.id}::text)`;
        const revision = sql<number>`coalesce((select k.revision from account_kits k where k.workspace_id=${workspace} and k.brand='studio/idea/'||${pieces.id}::text),0)`;
        const groups = (
          await tx.selectDistinct({ name: label }).from(pieces).where(ideas)
        )
          .map((r) => r.name)
          .filter(Boolean)
          .sort();
        const relatedGroups = related ? relatedTerms(q) : [];
        const searchable = sql`lower(concat_ws(' ',${pieces.title},${pieces.data}->>'topic',${pieces.data}->>'caption',${pieces.data}->>'angle',${pieces.data}->>'lines',${pieces.data}->>'variants'))`;
        const where = and(
          ideas,
          group ? sql`${label}=${group}` : undefined,
          goal ? eq(pieces.intent, goal) : undefined,
          origin === "radar"
            ? bank
            : origin === "studio"
              ? sql`${pieces.data}->>'radarKey' is null`
              : undefined,
          channel ? sql`${pieces.data}->>'platform'=${channel}` : undefined,
          relatedGroups.length
            ? and(
                ...relatedGroups.map((g) =>
                  or(...g.map((term) => sql`strpos(${searchable},${term})>0`)),
                ),
              )
            : q
              ? sql`strpos(lower(concat_ws(' ',${pieces.title},${pieces.data}->>'topic',${pieces.data}->>'caption',${pieces.data}->>'angle',${pieces.data}->'lines'->>0,${pieces.data}->'variants'->>0,${pieces.data}->'variants'->>1,${pieces.data}->'variants'->>2)),lower(${q}))>0`
              : undefined,
        );
        const [{ total }] = await tx
          .select({ total: count() })
          .from(pieces)
          .where(where);
        const pages = Math.max(1, Math.ceil(total / 24)),
          page = Math.min(requested, pages);
        const rows = await tx
          .select({
            id: pieces.id,
            group: label,
            revision,
            sequence: pieces.sequence,
            data: pieces.data,
          })
          .from(pieces)
          .where(where)
          .orderBy(desc(pieces.createdAt), desc(pieces.id))
          .limit(24)
          .offset((page - 1) * 24);
        return { rows, page, pages, total, groups };
      }),
    save: (key: string, index: number) =>
      run(async (tx) => {
        const pillars = key.startsWith("angle-")
          ? (
              await tx
                .select({ pillars: profiles.pillars })
                .from(profiles)
                .where(eq(profiles.workspaceId, workspace))
            )[0]?.pillars
          : null;
        const format = radarExample(key, pillars);
        const trend =
          !format && z.uuid().safeParse(key).success
            ? (
                await tx
                  .select({ data: pieces.data })
                  .from(pieces)
                  .where(
                    and(scope, eq(pieces.id, key), eq(pieces.kind, "trend")),
                  )
                  .for("share")
              )[0]?.data
            : undefined;
        if (!format && !trend) throw Error("Unknown format");
        const brandId = trend?.brandId ?? account;
        const radarKey = key + ":" + index;
        // Serialize retries and simultaneous saves from different tabs.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${workspace}),hashtext(${(brandId ?? "all") + radarKey}))`,
        );
        const [existing] = await tx
          .select({ id: pieces.id })
          .from(pieces)
          .where(
            and(
              bank,
              sql`${pieces.data}->>'radarKey'=${radarKey}`,
              sql`coalesce(${pieces.data}->>'brandId','')=${brandId ?? ""}`,
            ),
          )
          .limit(1);
        if (existing) return existing.id;
        const hooks =
          format?.hooks ??
          (trend!.links.length ? trend!.lines : trend!.variants);
        const caption = format?.description ?? trend!.caption;
        const angle = format?.why ?? trend!.angle;
        const data = draftSchema.parse({
          kind: "idea",
          brandId,
          radarKey,
          parentId: trend ? key : undefined,
          topic: format?.title ?? trend!.topic,
          intent: format?.intent ?? trend!.intent,
          platform: format?.platform ?? trend!.platform,
          mode: trend?.mode ?? "Teach",
          source: "Trend Radar",
          links: trend?.links ?? [],
          reader: trend?.reader ?? "",
          offerId: trend?.offerId,
          avatarId: trend?.avatarId,
          duration: 30,
          style: trend?.style ?? {
            fonts: themes[0].fonts,
            palette: themes[0].palette,
            alignment: "left",
            size: 86,
          },
          caption,
          angle,
          lines: [
            hooks[index],
            caption.slice(0, 240),
            angle.slice(0, 240) || "Explain the example.",
            format?.note ?? "Show a practical example.",
          ],
          variants: hooks.map((h) => h.slice(0, 160)),
        });
        const [saved] = await tx
          .insert(pieces)
          .values({
            workspaceId: workspace,
            kind: "idea",
            intent: data.intent,
            title: data.lines[0],
            data,
          })
          .returning({ id: pieces.id });
        await tx.insert(history).values({
          workspaceId: workspace,
          pieceId: saved.id,
          version: 1,
          data,
        });
        return saved.id;
      }),
  };
}
