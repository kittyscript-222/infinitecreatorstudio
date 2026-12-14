"use client";

import {
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { ChartColumn, Columns2 } from "lucide-react";
import {
  describeGap,
  metricLabels,
  metricValue,
  selectPair,
  type DataPoint,
  type Metric,
} from "@/lib/post-comparison";
import type { ReportPoint, ReportSummary } from "@/lib/performance-report";
import ExportReport from "./report";
import css from "./explorer.module.css";

const metrics = Object.keys(metricLabels) as Metric[];
const date = (p: DataPoint) => p.published.slice(0, 10);
const label = (p: DataPoint) =>
  `#${p.rank} · ${date(p)} · ${p.channel} · ${p.title}`;
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
function display(value: number, key: Metric) {
  if (key === "engagement") return value.toFixed(2) + "%";
  return value > 0 && value < 0.01 ? "<0.01" : number.format(value);
}

const CompareContext = createContext<((id: string) => void) | undefined>(
  undefined,
);
export function ComparePost({ id }: { id: string }) {
  const compare = useContext(CompareContext);
  return compare ? (
    <button
      className="secondary small"
      onClick={() => compare(id)}
      type="button"
    >
      <Columns2 size={15} />
      Compare
    </button>
  ) : null;
}

export default function Explorer(
  props: (
    | { posts: ReportPoint[]; report: ReportSummary }
    | { posts: DataPoint[]; report?: never }
  ) & { children: ReactNode },
) {
  const { posts, children } = props;
  const panel = useRef<HTMLElement>(null);
  const [comparison, show] = useState(false);
  const [first, setFirst] = useState<string>();
  const [second, setSecond] = useState<string>();
  const { a, b } = selectPair(posts, first, second);
  function compare(id: string) {
    setFirst(id);
    show(true);
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "start" });
  }
  const active = comparison && b;
  return (
    <CompareContext.Provider value={b ? compare : undefined}>
      {a && (
        <section
          ref={panel}
          className={"panel " + css.panel}
          aria-label="Explore results"
          tabIndex={-1}
        >
          <div className="row">
            <div className={css.tabs}>
              <button
                type="button"
                aria-pressed={!active}
                onClick={() => show(false)}
              >
                <ChartColumn size={16} />
                Post trends
              </button>
              {b && (
                <button
                  type="button"
                  aria-pressed={!!active}
                  onClick={() => show(true)}
                >
                  <Columns2 size={16} />
                  Compare posts
                </button>
              )}
            </div>
            <div className="actions">
              <span className="hint">
                {posts.length === 1
                  ? "Compare after your second post"
                  : posts.length + " posts in view"}
              </span>
              {props.report && (
                <ExportReport posts={props.posts} report={props.report} />
              )}
            </div>
          </div>
          {active ? (
            <Comparison
              posts={posts}
              a={a}
              b={b}
              setFirst={setFirst}
              setSecond={setSecond}
            />
          ) : (
            <Trend posts={posts} />
          )}
        </section>
      )}
      {children}
    </CompareContext.Provider>
  );
}

function Trend({ posts }: { posts: DataPoint[] }) {
  const [metric, choose] = useState<Metric>("engagement");
  const [selected, select] = useState<string>();
  const recent = [...posts]
    .sort((a, b) => a.published.localeCompare(b.published))
    .slice(-20);
  const current =
    recent.find((p) => p.id === selected) ?? recent[recent.length - 1];
  const max = Math.max(...recent.map((p) => p[metric]));
  return (
    <>
      <div className={"row " + css.controls}>
        <select
          aria-label="Trend metric"
          value={metric}
          onChange={(e) => choose(e.target.value as Metric)}
        >
          {metrics.map((m) => (
            <option key={m} value={m}>
              {metricLabels[m]}
            </option>
          ))}
        </select>
        <span className="hint">Latest {recent.length} · oldest to newest</span>
      </div>
      <div
        className={css.graph}
        role="group"
        aria-label={metricLabels[metric] + " by post"}
      >
        <div className={css.axis}>
          <span>{max ? display(max, metric) : ""}</span>
          <span>0</span>
        </div>
        <div className={css.plot}>
          {recent.map((p) => {
            const description = label(p) + " · " + display(p[metric], metric);
            return (
              <button
                key={p.id}
                type="button"
                title={description}
                aria-label={description}
                aria-pressed={p.id === current.id}
                onClick={() => select(p.id)}
                onFocus={() => select(p.id)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                  const sibling =
                    e.key === "ArrowLeft"
                      ? e.currentTarget.previousElementSibling
                      : e.currentTarget.nextElementSibling;
                  if (sibling instanceof HTMLButtonElement) sibling.focus();
                }}
              >
                <span
                  style={{ height: (max ? (100 * p[metric]) / max : 0) + "%" }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className={css.spotlight}>
        <div aria-live="polite">
          <span className="hint">
            {date(current)} · {current.channel} · #{current.rank} ·{" "}
            {current.score}/10
          </span>
          <strong>{current.title}</strong>
        </div>
        <div>
          <b>{display(current[metric], metric)}</b>
          <small>{metricLabels[metric]}</small>
        </div>
        <ComparePost id={current.id} />
      </div>
    </>
  );
}

type PickerProps = {
  posts: DataPoint[];
  a: DataPoint;
  b: DataPoint;
  setFirst: (id: string) => void;
  setSecond: (id: string) => void;
};
function Comparison({ posts, a, b, setFirst, setSecond }: PickerProps) {
  const [per, normalize] = useState(false);
  return (
    <>
      <div className={css.pickers}>
        {([a, b] as const).map((post, i) => (
          <label key={i}>
            <span>
              Post {i ? "B" : "A"} · {post.score}/10
            </span>
            <select
              value={post.id}
              aria-label={i ? "Post B" : "Post A"}
              onChange={(e) => (i ? setSecond : setFirst)(e.target.value)}
            >
              {posts.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={p.id === (i ? a : b).id}
                >
                  {label(p)}
                </option>
              ))}
            </select>
            <strong>{post.title}</strong>
          </label>
        ))}
      </div>
      <div className={css.controls}>
        <div className={css.tabs}>
          <button
            type="button"
            aria-pressed={!per}
            onClick={() => normalize(false)}
          >
            Totals
          </button>
          <button
            type="button"
            aria-pressed={per}
            onClick={() => normalize(true)}
          >
            Per 1,000 reached
          </button>
        </div>
      </div>
      <table className={css.table}>
        <thead>
          <tr>
            <th>Post A</th>
            <th>Metric</th>
            <th>Post B</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => {
            const left = metricValue(a, m, per),
              right = metricValue(b, m, per);
            const cell = (n: number) => (
              <td>
                {display(n, m)}
                <div>
                  <span
                    style={{
                      width:
                        (Math.max(left, right)
                          ? (100 * n) / Math.max(left, right)
                          : 0) + "%",
                    }}
                  />
                </div>
              </td>
            );
            return (
              <tr key={m}>
                {cell(left)}
                <th scope="row">{metricLabels[m]}</th>
                {cell(right)}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={css.insight} role="status">
        <strong>{describeGap(a, b)}</strong>
        <p className="hint">
          {Math.min(a.reach, b.reach) < 100 &&
            "Small samples can swing quickly. "}
          {per
            ? "Only likes, comments, saves and shares are scaled per 1,000 reached."
            : "Switch to rates to compare reactions across audiences of different sizes."}
        </p>
      </div>
    </>
  );
}
