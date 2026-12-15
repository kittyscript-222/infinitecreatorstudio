"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ownerFeedback } from "../feedback-actions";
import type { support } from "@/lib/db/feedback";
import { impacts, states, stages, type BoardItem } from "@/lib/feedback";
import { reportFailure } from "@/lib/failures";
import css from "../feedback.module.css";
type Data = Awaited<ReturnType<ReturnType<typeof support>["queue"]>>;
function Action({
  op,
  id,
  children,
}: {
  op: string;
  id?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState(""),
    [media, setMedia] = useState<{ url: string; video: boolean }>();
  useEffect(
    () => () => {
      if (media) URL.revokeObjectURL(media.url);
    },
    [media],
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          busy ||
          (op === "unpublish" &&
            !confirm("Remove this item and its votes from the board?"))
        )
          return;
        const form = e.currentTarget;
        const data = new FormData(form);
        data.set("op", op);
        if (id) data.set("id", id);
        setBusy(true);
        setNote("");
        try {
          const result = await ownerFeedback(data);
          setNote(result.error || result.notice || result.summary || "");
          if (result.file) {
            const { mime, data } = result.file;
            const video = mime.startsWith("video/");
            setMedia({
              video,
              url: video
                ? URL.createObjectURL(
                    new Blob(
                      [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
                      { type: mime },
                    ),
                  )
                : "data:image/webp;base64," + data,
            });
          }
          if (result.notice) {
            if (!id) form.reset();
            router.refresh();
          }
        } catch (error) {
          reportFailure("feedback.owner", error);
          setNote("Unable to confirm the change. Refresh to check its status.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>{children}</fieldset>
      {busy && <p role="status">Working…</p>}
      {note && <p role="status">{note}</p>}
      {media &&
        (media.video ? (
          <video controls src={media.url} />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={media.url} alt="Customer screenshot" />
        ))}
    </form>
  );
}
function BoardForm({ item }: { item?: BoardItem }) {
  return (
    <Action op="publish" id={item?.id}>
      <label>
        Title
        <input
          required
          minLength={3}
          maxLength={120}
          name="title"
          defaultValue={item?.title}
        />
      </label>
      <label>
        Description
        <textarea maxLength={800} name="detail" defaultValue={item?.detail} />
      </label>
      <label>
        Stage
        <select name="stage" defaultValue={item?.stage}>
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <button>{item ? "Save changes" : "Publish to everyone"}</button>
    </Action>
  );
}
export default function FeedbackDesk({
  page,
  data,
}: {
  page: number;
  data: Data;
}) {
  return (
    <div className={css.root}>
      <section className="panel fields">
        <h2>Customer signals</h2>
        {!data.metrics.length && (
          <p>Incoming reports and ratings will appear here.</p>
        )}
        {data.metrics.map((m) => (
          <div className="row" key={m.area}>
            <strong>
              {m.area} · {m.people} people
            </strong>
            <span>
              {m.bugs} open bugs · {m.good} positive · {m.bad} negative{" "}
              {m.hours !== null && "· " + m.hours + "h average to close"}
            </span>
          </div>
        ))}
        {data.themes.map((t) => (
          <small key={t.area + t.theme}>
            {t.area} · {t.theme} · {t.people} affected
          </small>
        ))}
        {!!data.metrics.length && (
          <Action op="summary">
            <small>
              Claude receives aggregate counts only. API charges apply.
            </small>
            <button className="secondary">Summarize with Claude</button>
          </Action>
        )}
      </section>
      <details className="panel fields">
        <summary>Voting board &amp; What’s new</summary>
        <p>
          Everyone in Studio can see these entries. Leave out customer details.
        </p>
        <details>
          <summary>New announcement or idea</summary>
          <BoardForm />
        </details>
        {data.board.map((b) => (
          <details key={JSON.stringify(b)}>
            <summary>
              {b.stage} · {b.title} · {b.votes} votes
            </summary>
            <BoardForm item={b} />
            <Action op="unpublish" id={b.id}>
              <button className="secondary">Remove from board</button>
            </Action>
          </details>
        ))}
      </details>
      <h2>Private requests</h2>
      <small>Open bugs first, ordered by impact. Times in UTC.</small>
      {data.rows.map((t) => (
        <article key={t.id}>
          <div className="row">
            <strong>
              {t.kind} · {t.area}{" "}
              {t.rating === 1 ? "· Thumbs up" : t.reason && "· " + t.reason}
            </strong>
            <span className={css.tag}>
              {t.state} · {impacts[t.severity]}
            </span>
          </div>
          <small>
            #{t.id.slice(0, 8)} · Customer {t.reporter} ·{" "}
            {new Date(t.created).toISOString().slice(0, 16).replace("T", " ")}
          </small>
          <p>{t.detail}</p>
          {!!t.diagnostics && (
            <details>
              <summary>Diagnostics</summary>
              <p>{JSON.stringify(t.diagnostics, null, 2)}</p>
            </details>
          )}
          {t.attached && (
            <Action op="file" id={t.id}>
              <button className="secondary">View private attachment</button>
            </Action>
          )}
          <details>
            <summary>Review and reply</summary>
            <Action op="change" id={t.id}>
              <input type="hidden" value={t.revision} name="revision" />
              <div key={t.revision} className="fields">
                <label>
                  Status
                  <select name="state" defaultValue={t.state}>
                    {states.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Impact
                  <select name="severity" defaultValue={t.severity}>
                    {impacts.map((s, i) => (
                      <option value={i} key={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Latest reply visible to customer
                  <textarea
                    name="reply"
                    defaultValue={t.reply}
                    maxLength={800}
                  />
                </label>
                {t.notify && (
                  <label>
                    <input type="checkbox" name="email" /> Email a status
                    notification
                  </label>
                )}
              </div>
              <button>Save update</button>
            </Action>
          </details>
        </article>
      ))}
      <nav className="row">
        {page > 0 && <Link href={"/ops?feedback=" + (page - 1)}>Previous</Link>}
        {data.more && <Link href={"/ops?feedback=" + (page + 1)}>Next</Link>}
      </nav>
    </div>
  );
}
