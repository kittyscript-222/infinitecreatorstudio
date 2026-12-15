"use client";
import { reportFailure } from "@/lib/failures";
import { useState } from "react";
import { attribution, compare, type Post, type Receipt } from "@/lib/week";
import { rate } from "@/lib/calendar";
import Link from "next/link";
import { z } from "zod";

function price(value: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    value / 100,
  );
}
export default function Outcomes({
  posts,
  receipts,
  storage,
}: {
  posts: Post[];
  receipts?: Receipt[];
  storage: string;
}) {
  const [first, setFirst] = useState(""),
    [second, setSecond] = useState("");
  const a = posts.find((p) => p.id === first),
    b = posts.find((p) => p.id === second);
  const test = a && b ? compare(a, b) : undefined;
  const [links, setLinks] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false),
    [error, setError] = useState("");
  const name = "order-links-v1" + storage;
  function load() {
    try {
      setLinks(
        z
          .record(z.uuid(), z.uuid())
          .parse(JSON.parse(localStorage.getItem(name) || "{}")),
      );
      setLoaded(true);
    } catch (failure) {
      reportFailure("outcomes.read", failure);
      setError("Saved links unavailable. Check browser storage.");
    }
  }
  function link(order: string, post: string) {
    const next = { ...links };
    if (post) next[order] = post;
    else delete next[order];
    try {
      if (JSON.stringify(links) !== (localStorage.getItem(name) || "{}")) {
        setError("Links changed in another tab. Reopen this page.");
        return;
      }
      localStorage.setItem(name, JSON.stringify(next));
      setLinks(next);
      setError("");
    } catch (failure) {
      reportFailure("outcomes.write", failure);
      setError("Couldn’t save the change on this device.");
    }
  }
  const option = (p: Post) => (
    <option key={p.id} value={p.id}>
      {p.published.toISOString().slice(0, 10)} · {p.platform} · {p.title}
    </option>
  );
  return (
    <>
      <section className="panel fields">
        <h2>Compare two posts</h2>
        <p>
          Pick the same platform and format. Try changing only the opener in
          your next pair.
        </p>
        <label>
          Post A
          <select
            value={first}
            onChange={(e) => {
              setFirst(e.target.value);
              setSecond("");
            }}
          >
            <option value="">Choose a post</option>
            {posts.filter((p) => p.reach > 0).map(option)}
          </select>
        </label>
        <label>
          Post B
          <select
            disabled={!a}
            value={second}
            onChange={(e) => setSecond(e.target.value)}
          >
            <option value="">Choose a comparable post</option>
            {a && posts.filter((p) => compare(a, p)).map(option)}
          </select>
        </label>
        {test && a && b && (
          <div className="inset" role="status">
            <strong>
              Interactions per reach · A {rate(a).toFixed(2)}% / B{" "}
              {rate(b).toFixed(2)}%
            </strong>
            <p>
              A minus B · {test.difference.toFixed(2)} percentage points for
              engagement and {test.saves.toFixed(2)} for saves. Reach was{" "}
              {a.reach} and {b.reach}. Audience and timing can also affect the
              result.
            </p>
          </div>
        )}
        <Link className="blue" href="/performance">
          Log a published post →
        </Link>
      </section>
      {receipts && (
        <section className="panel fields">
          <h2>Sales by post</h2>
          <p>
            Tracked store links assign orders automatically. You can match other
            orders on this device. Includes non-revoked orders among the latest
            50 paid purchases and up to 200 recent posts. Gross amounts only. A
            link is your assessment, not proof of causation.
          </p>
          {!receipts.length ? (
            <Link className="blue" href="/store">
              No eligible purchases yet. Open store →
            </Link>
          ) : !loaded ? (
            <button className="secondary" onClick={load}>
              View sales by post
            </button>
          ) : (
            <>
              {attribution(posts, receipts, links).map((g) => (
                <div key={(g.post?.id || "none") + g.currency} className="row">
                  <span>
                    {g.post?.title || "Unassigned or outside current posts"} ·{" "}
                    {g.count}
                  </span>
                  <strong>{price(g.amount, g.currency)}</strong>
                </div>
              ))}
              <details>
                <summary>Assign orders</summary>
                {receipts.map((r) => (
                  <label key={r.id}>
                    {r.label} · {price(r.amount, r.currency)} ·{" "}
                    {r.paid.toISOString().slice(0, 10)} · {r.id.slice(0, 6)}
                    <select
                      disabled={!!r.origin}
                      value={r.origin || links[r.id] || ""}
                      onChange={(e) => link(r.id, e.target.value)}
                    >
                      {r.origin && !posts.some((p) => p.id === r.origin) && (
                        <option value={r.origin}>
                          Tracked · outside recent posts
                        </option>
                      )}
                      <option value="">Unassigned</option>
                      {posts.filter((p) => p.published <= r.paid).map(option)}
                    </select>
                  </label>
                ))}
              </details>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </>
  );
}
