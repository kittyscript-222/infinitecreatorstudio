import { track } from "@/lib/trace";
import PostFiles from "./post-files";
import { CreateButton } from "@/app/launch";
import { IntentChip } from "@/app/intent-chip";
import Release from "./release";
import Preview from "./preview";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { editorial, labels } from "@/lib/db/editorial";
import { paths } from "@/lib/ai/model";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import Actions from "./actions";
export default async function Review({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ release?: string; before?: string }>;
}) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const s = await context(),
    workspace = s.id;
  const before = z.coerce
    .number()
    .int()
    .min(1)
    .max(2147483647)
    .optional()
    .catch(undefined)
    .parse((await searchParams).before);
  const result = await editorial(s.userId, s.id).detail(id, before);
  if (!result) notFound();
  const { piece: p, events, prior } = result,
    d = p.data,
    sequence = p.sequence,
    url = "/content/" + id;
  const adaptations = await editorial(s.userId, s.id).adaptations(
    id,
    d.brandId,
  );
  const editable = p.kind === "carousel" || p.kind === "reel";
  async function act(_: string, form: FormData) {
    "use server";
    return track("action.content.id.act", async () => {
      const c = await context(workspace);
      const response = await editorial(c.userId, workspace).act({
        id,
        sequence,
        action: form.get("action"),
        note: form.get("note") ?? "",
      });
      if ("error" in response) return response.error;
      revalidatePath("/", "layout");
      // Refresh in place so a same-URL redirect cannot reuse a stale review screen.
      if (response.id === id && before === undefined) return "";
      redirect("/content/" + response.id);
    });
  }
  const comparisons = [
    ...Array.from(
      { length: Math.max(d.lines.length, prior?.lines.length ?? 0) },
      (_, i) => ({
        name: (p.kind === "reel" ? "Beat " : "Slide ") + (i + 1),
        old: prior?.lines[i],
        value: d.lines[i],
      }),
    ),
    { name: "Caption", old: prior?.caption, value: d.caption },
  ];
  return (
    <Shell active="/content">
      <Link href="/content" className="eyebrow blue">
        ← Content library
      </Link>
      <div className="actions-inline my-4">
        {d.parentId && (
          <Link href={"/content/" + d.parentId} className="blue">
            Source →
          </Link>
        )}
        {editable && (
          <>
            <span>Draft</span>
            <span>→ {labels[p.review]}</span>
            <span>→ {p.scheduledFor ? "Planned" : "Calendar"}</span>
          </>
        )}
        {p.review === "review" && (
          <Link href="/review" className="blue">
            Review queue →
          </Link>
        )}
      </div>
      <h1 className="break-words">{p.title}</h1>
      {adaptations.length > 0 && (
        <details className="panel my-4">
          <summary>
            Created from this post · {adaptations.length}
            {adaptations.length === 20 ? " latest" : ""}
          </summary>
          {adaptations.map((child) => (
            <p key={child.id}>
              <Link className="blue" href={"/content/" + child.id}>
                {child.title} →
              </Link>{" "}
              · {child.kind} · {labels[child.review]}{" "}
              {child.scheduled &&
                " · " + child.scheduled.toISOString().slice(0, 10) + " UTC"}
            </p>
          ))}
        </details>
      )}
      {d.avatarId && <p className="hint">Customer · {d.reader}</p>}
      {!p.archived && (
        <div className="actions-inline my-4">
          <CreateButton
            className="secondary"
            seed={{
              id: p.id,
              title: p.title,
              platform: d.platform,
              intent: d.intent,
              offerId: d.offerId,
              avatarId: d.avatarId,
              format: p.kind === "carousel" ? "Reel" : "Carousel",
            }}
          >
            Repurpose this post
          </CreateButton>
          {s.role !== "member" && (
            <Link className="blue" href={"/audience/campaigns?from=" + p.id}>
              Adapt for email →
            </Link>
          )}
          {d.reference && (
            <a
              href={d.reference}
              className="blue"
              target="_blank"
              rel="noreferrer"
            >
              Reference ↗
            </a>
          )}
        </div>
      )}
      <div className="row">
        <div className="actions-inline">
          <IntentChip intent={d.intent} />
          {d.platform} · {d.kind} · v{p.version} ·{" "}
          {p.archived ? "Archived" : labels[p.review]}
        </div>
        {!p.archived && (
          <div className="actions-inline">
            {editable ? (
              <>
                <Link
                  className="button secondary"
                  href={paths[p.kind] + "/" + id}
                >
                  Open editor
                </Link>
                <Link className="button" href={"/planner?piece=" + id}>
                  Open planner
                </Link>
              </>
            ) : (
              <>
                <Link className="button secondary" href={"/reels?from=" + id}>
                  Write reel script
                </Link>
                <Link className="button" href={"/carousels?from=" + id}>
                  Build carousel
                </Link>
              </>
            )}
          </div>
        )}
      </div>
      {p.scheduledFor && (
        <p>
          Planned for{" "}
          {p.scheduledFor.toISOString().slice(0, 16).replace("T", " ")} UTC
        </p>
      )}
      <div className="columns">
        <section className="panel fields">
          <div className="eyebrow">Saved version · {p.version}</div>
          {d.kind === "carousel" && <Preview key={p.version} draft={d} />}
          {prior && (
            <details className="inset">
              <summary>Compare with v{p.version - 1}</summary>
              {comparisons
                .filter((c) => c.old !== c.value)
                .map((c) => (
                  <div className="mt-4" key={c.name}>
                    <strong>{c.name}</strong>
                    <p>
                      <del>{c.old}</del>
                    </p>
                    <p className="blue">{c.value}</p>
                  </div>
                ))}
              {JSON.stringify(prior.style) !== JSON.stringify(d.style) && (
                <p>Design settings changed.</p>
              )}
              {JSON.stringify(prior.cuts) !== JSON.stringify(d.cuts) && (
                <p>Caption cut times changed.</p>
              )}
              {prior.duration !== d.duration && (
                <p>
                  Timing changed from {prior.duration}s to {d.duration}s.
                </p>
              )}
            </details>
          )}
          {d.lines.map((line, i) => (
            <div key={i} className="review-line">
              <span className="eyebrow blue">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>{line}</div>
            </div>
          ))}
          <div className="eyebrow">Caption</div>
          <div className="whitespace-pre-wrap">{d.caption}</div>
          {editable && (
            <p className="hint">
              Review covers the saved copy and design settings. Check exported
              media separately before posting.
            </p>
          )}
        </section>
        <section className="fields">
          {!p.archived && editable && (
            <PostFiles key={p.version} draft={d} version={p.version} />
          )}
          {!p.archived && editable && d.platform === "Instagram" && (
            <Release
              brandId={d.brandId}
              reel={d.kind === "reel"}
              workspace={workspace}
              piece={p.id}
              version={p.version}
              due={p.scheduledFor}
              approved={p.review === "approved"}
              error={(await searchParams).release === "error"}
            />
          )}
          <Actions
            key={sequence}
            act={act}
            stage={p.review}
            archived={p.archived}
            manager={s.role !== "member"}
            editable={editable}
          />
          <div className="panel fields">
            <h2>Activity</h2>
            {!events.length && <p>No activity recorded yet.</p>}
            {events.slice(0, 20).map((e) => (
              <article className="review-event" key={e.sequence}>
                <strong>{e.action}</strong> · v{e.version}
                <div className="hint">
                  {e.name || e.email || "Former teammate"} ·{" "}
                  {e.time.toISOString().slice(0, 16).replace("T", " ")} UTC
                </div>
                {e.note && <p className="whitespace-pre-wrap">{e.note}</p>}
              </article>
            ))}
            {before && (
              <Link href={url} className="blue">
                Latest activity
              </Link>
            )}
            {events.length > 20 && (
              <Link
                href={url + "?before=" + events[19].sequence}
                className="blue"
              >
                Older activity →
              </Link>
            )}
          </div>
        </section>
      </div>
    </Shell>
  );
}
