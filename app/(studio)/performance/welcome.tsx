"use client";

import { useState } from "react";
import { ArrowUpRight, ArrowRight, FileUp, Plus, X } from "lucide-react";
import type { DataPoint } from "@/lib/post-comparison";
import Explorer, { ComparePost } from "./explorer";
import css from "./welcome.module.css";

function reveal(id: string) {
  const element = document.getElementById(id);
  if (!(element instanceof HTMLDetailsElement)) return;
  element.open = true;
  element.querySelector<HTMLElement>("summary")?.focus({ preventScroll: true });
  element.scrollIntoView({ block: "start" });
}

export function AddResults({ single = false }: { single?: boolean }) {
  return (
    <div className={css.actions}>
      <button
        className={single ? "" : "secondary small"}
        type="button"
        onClick={() => reveal("import-results")}
      >
        <FileUp size={17} />
        Import CSV
      </button>
      {single && (
        <button
          className="secondary"
          type="button"
          onClick={() => reveal("single-post")}
        >
          <Plus size={17} />
          Add one post
        </button>
      )}
    </div>
  );
}

export default function Welcome({ data }: { data: DataPoint[] }) {
  const [demo, open] = useState(false);
  const recent = [...data]
    .reverse()
    .sort((a, b) => a.published.localeCompare(b.published));
  const top = data[0];
  const points = recent.map((p, i) => [
    6 + (328 * i) / (recent.length - 1),
    102 - (92 * p.engagement) / top.engagement,
  ]);
  const path = "M" + points.map((p) => p.join(",")).join(" L");
  return (
    <section className={css.welcome}>
      <div className={css.intro}>
        <div>
          <div className="eyebrow blue">Your first report</div>
          <h2>Which posts are worth repeating?</h2>
          <p>
            Bring in your posts to see what people save, share and respond to.
            Each post gets a score out of 10 and a suggestion for your next
            draft.
          </p>
          <AddResults single />
          <small>Up to 200 posts per CSV · No credits needed</small>
        </div>
        <div className={css.preview}>
          <div className="row">
            <strong>Engagement</strong>
            <span className={css.tag}>Sample data</span>
          </div>
          <div className={css.rate}>
            {top.engagement.toFixed(2)}%{" "}
            <small>Best of {data.length} posts</small>
          </div>
          <svg
            viewBox="0 0 350 110"
            role="img"
            aria-label="Sample engagement rates from oldest to newest"
          >
            <defs>
              <linearGradient id="sample-fill" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#3459df" stopOpacity=".27" />
                <stop offset="1" stopColor="#3459df" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[10, 40, 70, 100].map((y) => (
              <path
                key={y}
                d={"M6," + y + "H334"}
                stroke="#dce4f3"
                strokeDasharray="4 5"
              />
            ))}
            <path d={path + " L334 104 L6 104 Z"} fill="url(#sample-fill)" />
            <path
              d={path}
              stroke="currentColor"
              strokeWidth="2.6"
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {points.map(([x, y], i) => (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={i === points.length - 1 ? 5 : 3}
                fill="white"
                stroke="currentColor"
                strokeWidth="2.2"
              />
            ))}
          </svg>
          <button
            type="button"
            onClick={() => open(!demo)}
            aria-expanded={demo}
            aria-controls="demo-results"
          >
            {demo ? (
              <>
                <X size={16} />
                Close example
              </>
            ) : (
              <>
                Explore sample report <ArrowRight size={17} />
              </>
            )}
          </button>
        </div>
      </div>
      <div id="demo-results" hidden={!demo}>
        {demo && (
          <>
            <div className={"row " + css.label}>
              <h3>Sample report</h3>
              <span className="hint">
                These examples stay separate from your results.
              </span>
            </div>
            <Explorer posts={data}>
              <div className={css.examples}>
                {data.slice(0, 3).map((p) => (
                  <div key={p.id}>
                    <span className="blue">#{p.rank}</span>
                    <div>
                      <strong>{p.title}</strong>
                      <small>
                        {p.channel} · {p.engagement.toFixed(2)}% engagement ·{" "}
                        {p.score}/10
                      </small>
                    </div>
                    <ComparePost id={p.id} />
                  </div>
                ))}
              </div>
            </Explorer>
            <button
              className="secondary small"
              type="button"
              onClick={() => {
                open(false);
                document.getElementById("performance-start")?.scrollIntoView();
              }}
            >
              Back to my results <ArrowUpRight size={16} />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
