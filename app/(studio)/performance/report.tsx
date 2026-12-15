"use client";

import { useRef, useState } from "react";
import { fields } from "@/lib/measurements";
import { createPortal } from "react-dom";
import { FileDown, Printer, Table2, X } from "lucide-react";
import {
  reportCsv,
  totals,
  type ReportPoint,
  type ReportSummary,
} from "@/lib/performance-report";
import css from "./report.module.css";

const num = (n: number) => n.toLocaleString("en-US");
type Props = { posts: ReportPoint[]; report: ReportSummary };

function download(posts: ReportPoint[], date: string) {
  const href = URL.createObjectURL(
    new Blob([reportCsv(posts)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = href;
  a.download = "post-performance-" + date + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

export default function ExportReport({ posts, report }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [date, setDate] = useState("");
  if (!posts.length) return null;
  const best = posts.find((p) => p.id === report.bestId) ?? posts[0];
  const { reach, total, average } = totals(posts);
  const summary = (
    <>
      <h2>Post performance</h2>
      <div className={css.subtitle}>{report.subtitle}</div>
      <dl className={css.numbers}>
        {[
          ["Posts", num(posts.length)],
          ["Total reach", num(reach)],
          ["Interactions", num(total)],
          ["Engagement", average.toFixed(2) + "%"],
        ].map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className={css.lead}>
        <div className={css.label}>
          {posts.length > 1 ? "Highest engagement" : "Post in view"} ·{" "}
          {best.engagement.toFixed(2)}%
        </div>
        <h3>{best.title}</h3>
        <div className={css.subtitle}>
          {best.channel} · {best.published.slice(0, 10)} · {best.source}
        </div>
        <p>
          <b>Next test. </b>
          {report.next}
        </p>
      </div>
    </>
  );
  return (
    <>
      <button
        type="button"
        className="secondary small"
        onClick={() => {
          setDate(new Date().toISOString().slice(0, 10));
          dialog.current?.showModal();
        }}
      >
        <FileDown size={16} />
        Export report
      </button>
      <dialog
        ref={dialog}
        aria-label="Export report"
        className={"studio-dialog " + css.dialog}
        onClose={() => setDate("")}
      >
        <div className="row">
          <span className={css.label}>Report preview</span>
          <button
            aria-label="Close report"
            className="small secondary"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            <X size={15} />
          </button>
        </div>
        {date && (
          <>
            {summary}
            <p className={css.note}>
              Includes titles and metrics for{" "}
              {posts.length === 1
                ? "the post"
                : "all " + posts.length + " posts"}{" "}
              in this report set, across all its pages. Review the account
              before sharing.
            </p>
            <div className={css.actions}>
              <button
                type="button"
                className="secondary"
                onClick={() => download(posts, date)}
              >
                <Table2 size={16} />
                Download CSV
              </button>
              <button type="button" onClick={() => window.print()}>
                <Printer size={16} />
                Print / Save PDF
              </button>
            </div>
          </>
        )}
      </dialog>
      {date &&
        createPortal(
          <div className={css.paper}>
            <div className={css.label}>
              Infinite Creator Studio <span>{date} UTC</span>
            </div>
            {summary}
            <p className={css.note}>
              Engagement divides likes, comments, saves and shares by reach.
              Total reach sums individual posts and can count people more than
              once. Ranks and scores compare all {report.benchmark}{" "}
              {report.benchmark === 1 ? "post" : "posts"} in this account view
              before filtering. A score of 5/10 represents the combined
              engagement rate when there are interactions.
            </p>
            <table aria-label="Post breakdown">
              <thead>
                <tr>
                  {[
                    "Rank",
                    "Post",
                    "Reach",
                    "Likes",
                    "Comments",
                    "Saves",
                    "Shares",
                    "Engagement",
                    "Score",
                  ].map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {posts.map((p) => (
                  <tr key={p.id}>
                    <td>#{p.rank}</td>
                    <td>
                      <b>{p.title}</b>
                      <small>
                        {p.channel}
                        <br />
                        {p.published.slice(0, 10)} · {p.source}
                      </small>
                    </td>
                    {fields.map((k) => (
                      <td key={k}>
                        {num(p[k])}
                        {report.sort === k + "Rate" && (
                          <small>
                            {((1000 * p[k]) / p.reach).toFixed(2)}/1k
                          </small>
                        )}
                      </td>
                    ))}
                    <td>{p.engagement.toFixed(2)}%</td>
                    <td>{p.score}/10</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
          document.body,
        )}
    </>
  );
}
