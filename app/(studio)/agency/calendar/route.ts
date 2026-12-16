import { track } from "@/lib/trace";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { billing } from "@/lib/commerce/plans";
import { hasElite, deliveryCsv } from "@/lib/agency";
import { scopedDb } from "@/lib/db/scoped";
import { pieces } from "@/lib/db/schema";
import { and, eq, gte, lt, sql, inArray } from "drizzle-orm";
export async function GET(req: Request) {
  return track("api.agency.calendar.GET", async () => {
    const { userId, id, role } = await context();
    const params = new URL(req.url).searchParams;
    const denied = () =>
      new Response(
        "Return to Agency desk and check your workspace, plan and profile.",
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    if (
      role === "member" ||
      params.get("workspace") !== id ||
      !hasElite(await billing(userId, id))
    )
      return denied();
    const profile = (await currentAccount()).options.find(
      (a) => a.id === params.get("profile"),
    );
    if (!profile) return denied();
    const start = new Date(),
      end = new Date(start.getTime() + 30 * 86400000);
    const rows = await scopedDb(userId, id).run(async (tx, access) => {
      if (access === "member") return null;
      return tx
        .select({
          title: pieces.title,
          kind: pieces.kind,
          scheduledFor: pieces.scheduledFor,
        })
        .from(pieces)
        .where(
          and(
            eq(pieces.workspaceId, id),
            eq(pieces.archived, false),
            eq(pieces.review, "approved"),
            inArray(pieces.kind, ["carousel", "reel"]),
            sql`${pieces.data}->>'brandId'=${profile.id}`,
            gte(pieces.scheduledFor, start),
            lt(pieces.scheduledFor, end),
          ),
        )
        .orderBy(pieces.scheduledFor, pieces.id)
        .limit(5001);
    });
    if (!rows) return denied();
    if (rows.length > 5000)
      return new Response("Calendar exceeds the 5,000 post export limit.", {
        status: 422,
      });
    return new Response(
      deliveryCsv(
        rows.flatMap((r) =>
          r.scheduledFor ? [{ ...r, scheduledFor: r.scheduledFor }] : [],
        ),
      ),
      {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Cache-Control": "private, no-store",
          "Content-Disposition":
            'attachment; filename="' +
            profile.handle.replace(/[^a-zA-Z0-9._-]/g, "_") +
            '-calendar.csv"',
        },
      },
    );
  });
}
