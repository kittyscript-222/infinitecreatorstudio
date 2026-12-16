import { issueReview } from "@/lib/client-review";
import { workspaceLimits } from "@/lib/db/tier";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import Link from "next/link";
import Shell from "@/app/shell";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import { editorial } from "@/lib/db/editorial";
import { paths } from "@/lib/ai/model";

import { revalidatePath } from "next/cache";
import Preview from "../content/[id]/preview";
import Actions from "../content/[id]/actions";

export const metadata = workspacePage("Review Queue");
export default async function ReviewQueue({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; item?: string }>;
}) {
  const { page, item } = await searchParams;
  const s = await context(),
    id = s.id,
    account = (await currentAccount()).active?.id;
  const portal =
    s.role !== "member" && (await workspaceLimits(s.userId, id)).portal;
  const db = editorial(s.userId, id);
  const { rows, total, filter, pages } = await db.search(
    { state: "review", page },
    account,
  );
  const index = Math.max(
    0,
    rows.findIndex((r) => r.id === item),
  );
  const row = rows[index];
  const result = row ? await db.detail(row.id) : undefined;
  const piece = result?.piece;
  const key = piece?.id,
    sequence = piece?.sequence;
  const next = rows[index + 1] ?? rows[0];
  const url = (key: string, n = filter.page) =>
    "/review?page=" + n + "&item=" + key;
  async function act(_: string, form: FormData) {
    "use server";
    return track("action.review.act", async () => {
      const c = await context(id);
      if ((await currentAccount()).active?.id !== account)
        return "Account changed. Reload before reviewing.";
      const action = form.get("action");
      if (!key || !["approve", "changes", "comment"].includes(String(action)))
        return "Select a review action.";
      const response = await editorial(c.userId, id).act({
        id: key,
        sequence,
        action,
        note: form.get("note") ?? "",
      });
      if ("error" in response) return response.error;
      revalidatePath("/", "layout");
      return "";
    });
  }
  return (
    <Shell active="/review">
      <div className="eyebrow blue">Review · {total} waiting</div>
      <h1>Review queue</h1>
      <p>
        Approve a saved version or request changes. Approval alone never
        publishes a post.
      </p>
      <Link className="blue" href="/planner">
        Open calendar →
      </Link>
      {!total ? (
        <StudioEmpty
          icon="review"
          title="All caught up"
          actions={
            <Link className="blue" href="/content?state=draft">
              Review drafts →
            </Link>
          }
        >
          Open a saved draft and submit it from Review &amp; history to bring it
          into the queue.
        </StudioEmpty>
      ) : !piece ||
        piece.review !== "review" ||
        piece.archived ||
        (account && piece.data.brandId !== account) ? (
        <Link className="blue" href="/review">
          Queue changed. Refresh →
        </Link>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="panel fields min-w-0">
            <div className="eyebrow">
              {piece.data.platform} · {piece.kind} · {piece.intent} · v
              {piece.version}
            </div>
            <h2>{piece.title}</h2>
            {piece.kind === "carousel" ? (
              <Preview draft={piece.data} key={piece.id} />
            ) : (
              <>
                <p>Script review · footage stays in Reel Studio.</p>
                {piece.data.lines.slice(1).map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </>
            )}
            <p className="whitespace-pre-wrap">{piece.data.caption}</p>
            <div className="actions-inline">
              <Link className="blue" href={paths[piece.kind] + "/" + piece.id}>
                Edit draft
              </Link>
              <Link className="blue" href={"/content/" + piece.id}>
                History & feedback
              </Link>
              {total > 1 && (
                <Link
                  className="button secondary"
                  href={
                    index + 1 < rows.length
                      ? url(next.id)
                      : url("", filter.page < pages ? filter.page + 1 : 1)
                  }
                >
                  Skip →
                </Link>
              )}
            </div>
          </section>
          <div className="fields self-start min-w-0">
            {result?.events[0]?.note && (
              <p role="status" className="whitespace-pre-wrap">
                Latest feedback · {result.events[0].note}
              </p>
            )}
            {portal && (
              <details className="panel">
                <summary>Client review link</summary>
                <p>
                  Anyone with this link can read this draft’s copy and leave one
                  response within 72 hours. A comment or edit invalidates the
                  link. You retain final approval.
                </p>
                <label>
                  Copy private link
                  <input
                    readOnly
                    value={
                      process.env.APP_URL +
                      "/client-review#" +
                      issueReview({
                        user: s.userId,
                        workspace: id,
                        piece: piece.id,
                        sequence: piece.sequence,
                      })
                    }
                  />
                </label>
              </details>
            )}
            <Actions
              queue
              key={piece.id + ":" + sequence}
              act={act}
              stage={piece.review}
              manager={s.role !== "member"}
              editable
              archived={false}
            />
            <details className="panel">
              <summary>Choose another post</summary>
              {rows.map((r) => (
                <Link className="block blue mt-3" key={r.id} href={url(r.id)}>
                  {r.title}
                </Link>
              ))}
              {filter.page > 1 && (
                <Link href={url("", filter.page - 1)}>← Previous page </Link>
              )}
              {filter.page < pages && (
                <Link href={url("", filter.page + 1)}>Next page →</Link>
              )}
            </details>
          </div>
        </div>
      )}
    </Shell>
  );
}
