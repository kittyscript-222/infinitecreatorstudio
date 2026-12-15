import { and, desc, eq, sql, count } from "drizzle-orm";
import { z } from "zod";
import { platform, draftSchema, type Draft } from "../ai/model";
import { formats } from "../radar";
import { themes } from "../themes";
import { scopedDb } from "./scoped";
import { pieces, history } from "./schema";

export const ideaFilters = z.object({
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
        const { q, origin, channel } = ideaFilters.parse(input);
        const where = and(
          ideas,
          goal ? eq(pieces.intent, goal) : undefined,
          origin === "radar"
            ? bank
            : origin === "studio"
              ? sql`${pieces.data}->>'radarKey' is null`
              : undefined,
          channel ? sql`${pieces.data}->>'platform'=${channel}` : undefined,
          q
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
            sequence: pieces.sequence,
            data: pieces.data,
          })
          .from(pieces)
          .where(where)
          .orderBy(desc(pieces.createdAt), desc(pieces.id))
          .limit(24)
          .offset((page - 1) * 24);
        return { rows, page, pages, total };
      }),
    save: (key: string, index: number) =>
      run(async (tx) => {
        const format = formats.find((f) => f.id === key);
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
