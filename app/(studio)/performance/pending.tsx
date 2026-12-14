"use client";

import { useState } from "react";
import { Clock3 } from "lucide-react";
import { fields, hasValue } from "@/lib/measurements";
import type { PendingPost } from "@/lib/instagram";
import MetricsEditor from "./metrics-editor";
import css from "./measurements.module.css";

type Row = PendingPost & { connection: string; handle: string };
export default function Pending({
  posts,
  account,
  workspace,
  expanded,
}: {
  posts: Row[];
  account: string;
  workspace: string;
  expanded: boolean;
}) {
  const [limit, show] = useState(5);
  return (
    <details className={"panel " + css.pending} open={expanded}>
      <summary>
        <Clock3 size={18} className="inline blue" /> Waiting for Insights ·{" "}
        {posts.length}
      </summary>
      <p className="hint">
        Instagram returned part of the data. Fill in the missing counts to rank
        a post now, or wait for the next complete sync.
      </p>
      {posts.slice(0, limit).map((p) => (
        <article key={p.external}>
          <div>
            <span className="hint">
              @{p.handle} · {p.published.slice(0, 10)}
              {p.format && " · " + p.format}
            </span>
            <strong>{p.title}</strong>
            <dl>
              {fields.map((k) => (
                <div key={k}>
                  <dt>{k}</dt>
                  {hasValue(p, k) ? (
                    <dd>{p[k]!.toLocaleString("en-US")}</dd>
                  ) : (
                    <dd className={css.missing} aria-label="Missing">
                      —
                    </dd>
                  )}
                </div>
              ))}
            </dl>
          </div>
          <div>
            <MetricsEditor
              title={p.title}
              account={account}
              workspace={workspace}
              initial={p}
              target={{
                type: "complete",
                connection: p.connection,
                external: p.external,
                format: p.format,
              }}
            />
            {p.permalink && (
              <a
                className="blue"
                href={p.permalink}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on Instagram ↗
              </a>
            )}
          </div>
        </article>
      ))}
      {posts.length > limit && (
        <button className="secondary small" onClick={() => show(limit + 10)}>
          Show more · {posts.length - limit} left
        </button>
      )}
    </details>
  );
}
