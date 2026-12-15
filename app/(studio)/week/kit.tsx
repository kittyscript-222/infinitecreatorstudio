"use client";
import { reportFailure } from "@/lib/failures";
import { useState } from "react";
import Link from "next/link";
import { packageText, type Card } from "@/lib/week";
import { download } from "@/lib/render";
export type Review = {
  id: string;
  lines: string[];
  caption: string;
  review: string;
  score: number;
  note: string;
};
export type ReadKit = (ids: string[]) => Promise<Review[]>;
export default function Kit({ cards, read }: { cards: Card[]; read: ReadKit }) {
  const [rows, set] = useState<Review[]>([]),
    [status, say] = useState(""),
    [busy, wait] = useState(false),
    [channel, select] = useState("All channels");
  const results = cards.flatMap((c) => (c.result ? [c.result] : []));
  async function load() {
    wait(true);
    set([]);
    say("");
    try {
      const data = await read(results);
      set(data);
      if (data.length !== results.length)
        say(
          "Some drafts are unavailable. Check your account and refresh before exporting.",
        );
    } catch (failure) {
      reportFailure("plan.review", failure);
      say("Could not load saved drafts. Check the account and try again.");
    } finally {
      wait(false);
    }
  }
  if (!results.length) return null;
  const output = cards.flatMap((c) => {
    const row = rows.find((r) => r.id === c.result);
    if (!row) return [];
    return [
      {
        ...row,
        date: c.date,
        copy: packageText(row.lines, row.caption).filter(
          (x) => channel === "All channels" || x.name === channel,
        ),
      },
    ];
  });
  return (
    <section className="panel fields">
      <div className="row">
        <h2>Campaign review</h2>
        <button disabled={busy} onClick={load} className="secondary">
          {busy
            ? "Checking drafts…"
            : rows.length
              ? "Refresh review"
              : "Review campaign"}
        </button>
      </div>
      <p className="hint">
        Check saved drafts side by side and download copy for seven channels.
        Scores estimate editorial quality. Exporting leaves approvals and
        publishing unchanged.
      </p>
      {status && <p role="alert">{status}</p>}
      {output.length > 0 && (
        <>
          <div className="pair">
            <label>
              Copy to include
              <select value={channel} onChange={(e) => select(e.target.value)}>
                <option>All channels</option>
                {packageText(["x", "y"], "").map((x) => (
                  <option key={x.name}>{x.name}</option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={output.length !== results.length}
              onClick={() =>
                download(
                  new Blob(
                    [
                      output
                        .map((o) =>
                          [
                            o.date + " · " + o.review,
                            ...o.copy.map((c) => c.name + "\n" + c.text),
                          ].join("\n\n"),
                        )
                        .join("\n\n─────────\n\n"),
                    ],
                    { type: "text/plain;charset=utf-8" },
                  ),
                  "campaign-copy.txt",
                )
              }
            >
              Download campaign copy
            </button>
          </div>
          {output.map((o) => (
            <details key={o.id}>
              <summary>
                {o.date} · {o.score}/10 · {o.lines[0]}
              </summary>
              <p className="hint">
                {o.review} · {o.note}
              </p>
              <Link className="blue" href={"/content/" + o.id}>
                Open draft →
              </Link>
              {o.copy.map((c) => (
                <div key={c.name}>
                  <strong>{c.name}</strong>
                  <p style={{ whiteSpace: "pre-wrap" }}>{c.text}</p>
                </div>
              ))}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
