"use client";
import { useState, useEffect, useRef } from "react";
import { reportFailure } from "@/lib/failures";
type Copy = {
  title: string;
  kind: string;
  version: number;
  lines: string[];
  caption: string;
};
export default function Portal({
  review,
}: {
  review: (
    token: string,
    response?: unknown,
  ) => Promise<Copy | "received" | null>;
}) {
  const [item, show] = useState<Copy | "received" | null>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const token = useRef("");
  useEffect(() => {
    token.current = location.hash.slice(1);
    let alive = true;
    void review(token.current)
      .then((result) => {
        if (alive) show(result);
      })
      .catch((e) => {
        reportFailure("client.review", e);
        if (alive) show(null);
      });
    return () => {
      alive = false;
    };
  }, [review]);
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <div className="eyebrow blue">Private copy review</div>
      {item === undefined ? (
        <p role="status">Opening draft…</p>
      ) : item === null ? (
        <p role="alert">
          This link is unavailable. It may have expired, changed or already
          received feedback. Ask your team for a new link.
        </p>
      ) : item === "received" ? (
        <h1>Feedback received. Your team will review it before publishing.</h1>
      ) : (
        <>
          <h1 className="text-3xl my-5 break-words">{item.title}</h1>
          <p>
            {item.kind} · Version {item.version}
          </p>
          {item.lines.map((line, i) => (
            <div className="panel my-3 whitespace-pre-wrap break-words" key={i}>
              {line}
            </div>
          ))}
          <h2>Caption</h2>
          <p className="whitespace-pre-wrap break-words">{item.caption}</p>
          <form
            className="panel fields mt-6"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const form = new FormData(e.currentTarget),
                note = String(form.get("note")).trim();
              const choice = (
                e.nativeEvent as SubmitEvent
              ).submitter?.getAttribute("value");
              if (!choice) return;
              if (choice === "Request changes" && !note) {
                warn("Describe the change you need.");
                return;
              }
              wait(true);
              warn("");
              try {
                show(await review(token.current, { note, choice }));
              } catch (e) {
                reportFailure("client.review", e);
                warn(
                  "Unable to confirm feedback. Check with your team before retrying.",
                );
              } finally {
                wait(false);
              }
            }}
          >
            <label>
              Feedback
              <textarea name="note" maxLength={950} rows={4} />
            </label>
            <p>
              One response per draft version. Your response goes to the team for
              final approval.
            </p>
            {error && <p role="alert">{error}</p>}
            <button value="Approve copy" disabled={busy}>
              Approve copy
            </button>
            <button
              value="Request changes"
              className="secondary"
              disabled={busy}
            >
              Request changes
            </button>
          </form>
        </>
      )}
    </main>
  );
}
