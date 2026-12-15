"use client";
import { useState, useEffect, useRef } from "react";
import {
  ThumbsUp,
  ThumbsDown,
  Bug,
  Lightbulb,
  MessageSquare,
  Inbox,
  ArrowUp,
  Star,
} from "lucide-react";
import { customerFeedback } from "./feedback-actions";
import { recentFailures, reportFailure } from "@/lib/failures";
import {
  areas,
  guidance,
  impacts,
  reasons,
  routes,
  type Area,
  type Feed,
  type Submission,
} from "@/lib/feedback";
import css from "./feedback.module.css";
type Signal = { area: Area; rating: 1 | -1 };
type View = Submission["kind"] | "My requests" | "What’s new";
const links = [
  ["Bug", "Report a bug", Bug],
  ["Feature", "Request a feature", Lightbulb],
  ["Feedback", "Send feedback", MessageSquare],
  ["My requests", "My requests", Inbox],
  ["What’s new", "What’s new", Star],
] as const;
export function Rate({ area }: { area: Area }) {
  return (
    <span className={css.rate}>
      Rate this {area.toLowerCase()}
      {([1, -1] as const).map((rating) => (
        <button
          type="button"
          key={rating}
          className="secondary"
          aria-label={area + (rating === 1 ? " thumbs up" : " thumbs down")}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("studio-rating", { detail: { area, rating } }),
            )
          }
        >
          {rating === 1 ? <ThumbsUp size={16} /> : <ThumbsDown size={16} />}
        </button>
      ))}
    </span>
  );
}
async function compactScreenshot(file: File) {
  if (file.size <= 600000) return file;
  if (
    file.size > 12000000 ||
    !["image/jpeg", "image/webp", "image/png"].includes(file.type)
  )
    return;
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1440 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.78),
    );
    if (blob && blob.size <= 600000)
      return new File([blob], "screenshot.webp", { type: blob.type });
  } finally {
    bitmap.close();
  }
}
function device() {
  const ua = navigator.userAgent;
  return {
    browser: /Edg/.test(ua)
      ? "Edge"
      : /Firefox|FxiOS/.test(ua)
        ? "Firefox"
        : /Chrome|CriOS/.test(ua)
          ? "Chrome"
          : /Safari/.test(ua)
            ? "Safari"
            : "Other",
    system: /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "Other",
    screen:
      innerWidth < 600 ? "Phone" : innerWidth < 1000 ? "Tablet" : "Desktop",
    errors: recentFailures(),
  } as const;
}
export function FeedbackCenter({
  user,
  workspace,
  path,
  signal,
  back,
  onViewChange,
}: {
  onViewChange: (active: boolean) => void;
  user: string;
  workspace: string;
  path: string;
  signal?: Signal;
  back: () => void;
}) {
  const [view, go] = useState<View | undefined>(signal ? "Rating" : undefined);
  const [feed, set] = useState<Feed>(),
    [page, paginate] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, tell] = useState(""),
    [reason, choose] = useState<(typeof reasons)[number]>(),
    [rated, rate] = useState(signal?.rating);
  const request = useRef(""),
    lock = useRef(false);
  const feature = signal?.area ?? routes[path.split("/")[1]] ?? "Other";
  const [info] = useState(device);
  async function send(
    payload: { op: string; [k: string]: unknown },
    file?: File,
  ) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    tell("");
    try {
      const data = new FormData();
      data.set("payload", JSON.stringify(payload));
      data.set("user", user);
      data.set("workspace", workspace);
      if (file?.size) {
        const attachment = await compactScreenshot(file).catch(() => undefined);
        if (!attachment) {
          fail("Try a smaller screenshot or a recording under 600 KB.");
          return;
        }
        data.set("file", attachment);
      }
      const result = await customerFeedback(data);
      if (!result.feed) {
        fail(result.error || "Please try again.");
        return;
      }
      set(result.feed);
      paginate(Number(payload.page ?? 0));
      if (payload.op === "submit") {
        request.current = "";
        go("My requests");
        tell("Thanks. Your feedback is saved privately.");
      }
      if (payload.op === "remove")
        tell("Request removed. Any associated writing preference was cleared.");
    } catch (e) {
      reportFailure("feedback.submit", e);
      fail("Couldn’t confirm your change. Check My requests before retrying.");
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  function navigate(next?: View) {
    if (busy) return;
    if (!next && signal) {
      back();
      return;
    }
    onViewChange(!!next);
    fail("");
    tell("");
    go(next);
    choose(undefined);
    rate(undefined);
    request.current = "";
    if (next === "My requests" || next === "Feature" || next === "What’s new")
      void send({ op: "read", page: 0 });
  }
  const title =
    links.find(([v]) => v === view)?.[1] ??
    "Rate this " + feature.toLowerCase();
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view) top.current?.scrollIntoView({ block: "nearest" });
  }, [view]);
  if (!view)
    return (
      <section className={css.root}>
        <h3 className="eyebrow">Feedback center</h3>
        <div className={css.menu}>
          {links.map(([v, name, Icon]) => (
            <button
              type="button"
              className="secondary"
              key={v}
              onClick={() => navigate(v)}
            >
              <Icon size={17} />
              {name}
            </button>
          ))}
        </div>
      </section>
    );
  return (
    <section ref={top} className={css.root}>
      <div className="row">
        <strong>{title}</strong>
        <button
          type="button"
          disabled={busy}
          className="secondary small"
          onClick={() => navigate()}
        >
          ← Back
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Working…</p>}
      {view === "My requests" && feed && (
        <>
          {!feed.mine.length && (
            <p>Your feedback and replies will appear here.</p>
          )}
          {feed.mine.map((t) => (
            <article key={t.id}>
              <div className="row">
                <strong>
                  {t.area} · {t.kind}
                </strong>
                <span className={css.tag}>{t.state}</span>
              </div>
              <small>
                #{t.id.slice(0, 8)} · {new Date(t.updated).toLocaleDateString()}
                {t.attached ? " · File attached" : ""}
              </small>
              {t.rating && <p>{t.rating === 1 ? "Helpful" : t.reason}</p>}
              <p>{t.detail}</p>
              {t.learn && <small>Shapes future writing in this studio</small>}
              {t.reply && <blockquote>Studio reply · {t.reply}</blockquote>}
              <button
                className="secondary small"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      "Delete this report, its attachment and any writing preference?",
                    )
                  )
                    void send({ op: "remove", id: t.id });
                }}
              >
                Delete request
              </button>
            </article>
          ))}
          <div className="row">
            {page > 0 && (
              <button
                className="secondary"
                onClick={() => send({ op: "read", page: page - 1 })}
              >
                Newer
              </button>
            )}
            {feed.more && (
              <button
                className="secondary"
                onClick={() => send({ op: "read", page: page + 1 })}
              >
                Older
              </button>
            )}
          </div>
        </>
      )}
      {view !== "My requests" && view !== "What’s new" && (
        <form
          key={view}
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const file = fields.get("file");
            if (!request.current) request.current = crypto.randomUUID();
            void send(
              {
                op: "submit",
                value: {
                  id: request.current,
                  kind: view,
                  area: fields.get("area") ?? feature,
                  detail: String(fields.get("detail") ?? "").trim(),
                  rating: view === "Rating" ? rated : undefined,
                  reason:
                    view === "Rating" && rated === -1 ? reason : undefined,
                  severity: Number(fields.get("severity") ?? 1),
                  notify: fields.has("notify"),
                  learn: fields.has("learn"),
                  diagnostics: fields.has("diagnostics") ? info : undefined,
                },
              },
              file instanceof File ? file : undefined,
            );
          }}
        >
          <fieldset className="fields" disabled={busy}>
            {view !== "Rating" && (
              <label>
                Feature
                <select name="area" defaultValue={feature}>
                  {areas.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
            )}
            {view === "Bug" && (
              <label>
                How much does this affect you?
                <select name="severity" defaultValue="1">
                  {impacts.map((a, i) => (
                    <option key={a} value={i}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {view === "Rating" && (
              <>
                <div className={css.menu}>
                  {([1, -1] as const).map((n) => (
                    <button
                      type="button"
                      key={n}
                      className={n === rated ? "" : "secondary"}
                      aria-pressed={n === rated}
                      onClick={() => {
                        rate(n);
                        choose(undefined);
                      }}
                    >
                      {n === 1 ? "Helpful" : "Needs work"}
                    </button>
                  ))}
                </div>
                {rated === -1 && (
                  <label>
                    What missed the mark?
                    <select
                      required
                      value={reason ?? ""}
                      onChange={(e) =>
                        choose(e.target.value as (typeof reasons)[number])
                      }
                    >
                      <option value="">Choose a reason</option>
                      {reasons.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                )}
                {rated === -1 && reason && reason in guidance && (
                  <label className="check">
                    <input type="checkbox" name="learn" />
                    Use this preference for my future AI writing in this studio.
                    Only a preset tip goes to Claude. Delete the request to
                    stop.
                  </label>
                )}
              </>
            )}
            <label>
              {view === "Bug"
                ? "Steps to reproduce, what you expected and what happened"
                : view === "Feature"
                  ? "What would you like to do?"
                  : view === "Rating"
                    ? "Anything else? (optional)"
                    : "What’s working or getting in your way?"}
              <textarea
                name="detail"
                required={view !== "Rating"}
                minLength={view === "Rating" ? 0 : 3}
                maxLength={3000}
                rows={4}
              />
            </label>
            <small>
              Private to you and support. Leave out passwords, private messages
              and client information.
            </small>
            {view === "Bug" && (
              <>
                <label>
                  Optional screenshot or short recording
                  <input
                    type="file"
                    name="file"
                    accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                  />
                </label>
                <small>
                  Screenshots up to 12 MB are compressed on your device if
                  needed. Recordings must be under 600 KB. Check for private
                  details, including audio and video metadata.
                </small>
                <label className="check">
                  <input type="checkbox" name="diagnostics" defaultChecked />
                  Include {info.browser}, {info.system},{" "}
                  {info.screen.toLowerCase()} layout, app version and{" "}
                  {info.errors.length} recent error references. No page
                  contents.
                </label>
              </>
            )}
            <label className="check">
              <input type="checkbox" name="notify" />
              Email me when support posts an update
            </label>
            <button type="submit">
              {view === "Rating"
                ? "Send rating"
                : view === "Bug"
                  ? "Submit report"
                  : "Send privately"}
            </button>
          </fieldset>
        </form>
      )}
      {(view === "Feature" || view === "What’s new") && feed && (
        <>
          <h3 className="eyebrow">
            {view === "Feature" ? "Vote on feature ideas" : "Updates and plans"}
          </h3>
          {!feed.board.some((b) =>
            view === "Feature" ? b.stage !== "Shipped" : b.stage !== "Voting",
          ) && <p>No updates yet.</p>}
          {feed.board
            .filter((b) =>
              view === "Feature" ? b.stage !== "Shipped" : b.stage !== "Voting",
            )
            .map((b) => (
              <article key={b.id}>
                <span className={css.tag}>{b.stage}</span>
                <strong>{b.title}</strong>
                <p>{b.detail}</p>
                {b.stage !== "Shipped" && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={b.voted}
                    className={b.voted ? "" : "secondary"}
                    onClick={() =>
                      send({ op: "vote", id: b.id, yes: !b.voted })
                    }
                  >
                    <ArrowUp size={14} /> {b.voted ? "Voted" : "Vote"} ·{" "}
                    {b.votes}
                  </button>
                )}
              </article>
            ))}
        </>
      )}
    </section>
  );
}
