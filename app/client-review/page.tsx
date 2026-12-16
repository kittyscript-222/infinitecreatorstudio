import { sql, and, eq } from "drizzle-orm";
import { z } from "zod";
import { track } from "@/lib/trace";
import { readReview } from "@/lib/client-review";
import { scopedDb } from "@/lib/db/scoped";
import { pieces } from "@/lib/db/schema";
import { limits } from "@/lib/db/tier";
import { reserve } from "@/lib/db/limits";
import Portal from "./portal";
export const metadata = {
  title: "Private draft review",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
const feedback = z.object({
  choice: z.enum(["Approve copy", "Request changes"]),
  note: z.string().trim().max(950),
});
export default function Page() {
  async function review(token: string, response?: unknown) {
    "use server";
    return track("action.client.review", async () => {
      const grant = readReview(token);
      if (!grant || !(await reserve("clientReview", token))) return null;
      const reply =
        response === undefined ? undefined : feedback.safeParse(response);
      if (
        reply &&
        (!reply.success ||
          (reply.data.choice === "Request changes" && !reply.data.note))
      )
        return null;
      const { workspace, user, piece, sequence } = grant;
      return scopedDb(user, workspace).run(async (tx, role) => {
        if (role === "member" || !(await limits(tx, workspace)).portal)
          return null;
        const scope = and(
          eq(pieces.id, piece),
          eq(pieces.workspaceId, workspace),
          eq(pieces.sequence, sequence),
          eq(pieces.review, "review"),
          eq(pieces.archived, false),
        );
        const [row] = await tx
          .select({
            version: pieces.version,
            title: pieces.title,
            data: pieces.data,
            kind: pieces.kind,
          })
          .from(pieces)
          .where(scope)
          .for("update");
        if (!row || !["carousel", "reel"].includes(row.kind)) return null;
        if (reply?.success) {
          const message =
            "Client review link · " +
            reply.data.choice +
            "\n" +
            reply.data.note;
          await tx.execute(
            sql`select set_config('app.review_note',${message},true)`,
          );
          // The normal activity trigger increments the sequence. Only a workspace manager may approve.
          await tx.update(pieces).set({ review: "review" }).where(scope);
          return "received" as const;
        }
        return {
          title: row.title,
          kind: row.kind,
          version: row.version,
          lines: row.data.lines,
          caption: row.data.caption,
        };
      });
    });
  }
  return <Portal review={review} />;
}
