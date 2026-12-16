"use client";
import { useState } from "react";
import Link from "next/link";
import { repurpose } from "@/lib/repurpose";
import type { Draft, RequestData } from "@/lib/ai/model";
import { costs } from "@/lib/credits";
import { reportFailure } from "@/lib/failures";
import styles from "../briefing.module.css";
export default function Directions({
  source,
  platform,
  idea,
  ai,
  generate,
  avatarId,
}: {
  source: string;
  platform: Draft["platform"];
  idea?: { id: string; data: Draft };
  ai: boolean;
  avatarId?: string | null;
  generate: (
    input: RequestData,
  ) => Promise<{ result: string } | { error: string; pending?: boolean }>;
}) {
  const [open, expand] = useState(false);
  const choices = repurpose(source);
  const [index, pick] = useState(0),
    [edits, write] = useState<Record<number, string>>({}),
    [busy, wait] = useState(false),
    [pending, retry] = useState<RequestData>(),
    [error, say] = useState(""),
    [saved, add] = useState<Record<number, string>>({});
  const item = choices[index],
    topic = edits[index] ?? item.brief;
  const locked = !!pending || busy;
  async function create(paid: boolean) {
    if (busy) return;
    const input = pending ?? {
      key: crypto.randomUUID(),
      direction: index,
      kind: item.kind,
      mode: item.mode,
      topic,
      platform,
      count: 7,
      ai: paid,
      sourceId: idea?.id,
      story: item.story,
      avatarId: idea?.data.avatarId ?? avatarId,
      offerId: idea?.data.offerId,
      intent: idea?.data.intent ?? "Grow",
    };
    wait(true);
    retry(input);
    say("");
    try {
      const result = await generate(input);
      if ("error" in result) {
        say(result.error);
        if (!result.pending) retry(undefined);
      } else {
        add({ ...saved, [index]: result.result });
        retry(undefined);
      }
    } catch (error) {
      reportFailure("tools.action", error);
      say("Connection interrupted. Retry to check the same request.");
    } finally {
      wait(false);
    }
  }
  return (
    <details
      className={styles.box}
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>One source, ten directions</summary>
      {open && (
        <div className={styles.rows}>
          <label>
            Creative direction
            <select
              value={index}
              disabled={locked}
              onChange={(e) => {
                pick(Number(e.target.value));
                say("");
              }}
            >
              {choices.map((c, i) => (
                <option key={c.name} value={i}>
                  {i + 1}. {c.name}
                  {saved[i] ? " ✓" : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            Working brief
            <textarea
              rows={5}
              disabled={locked || !!saved[index]}
              maxLength={1200}
              value={topic}
              onChange={(e) => write({ ...edits, [index]: e.target.value })}
            />
          </label>
          <p>
            Creates{" "}
            {item.kind === "idea"
              ? "an idea outline"
              : item.kind === "carousel"
                ? item.story
                  ? "a story deck"
                  : "a carousel"
                : "a reel script"}{" "}
            for review.{" "}
            {ai &&
              "Claude uses the brief, source idea when selected and brand context."}
          </p>
          <div className={styles.actions}>
            {saved[index] ? (
              <Link className="blue" href={"/content/" + saved[index]}>
                Open saved draft →
              </Link>
            ) : (
              <>
                <button
                  type="button"
                  className="small secondary"
                  disabled={busy || topic.trim().length < 2}
                  onClick={() => void create(false)}
                >
                  {busy
                    ? "Creating…"
                    : pending
                      ? "Retry same request"
                      : "Create template · Free"}
                </button>
                {ai && !pending && (
                  <button
                    type="button"
                    className="small"
                    disabled={busy || topic.trim().length < 2}
                    onClick={() => void create(true)}
                  >
                    Claude · {costs[item.kind]} credits
                  </button>
                )}
              </>
            )}
            <a
              className="blue"
              download="creative-briefs.txt"
              href={
                "data:text/plain;charset=utf-8," +
                encodeURIComponent(
                  choices
                    .map((c, i) => c.name + "\n" + (edits[i] ?? c.brief))
                    .join("\n\n"),
                )
              }
            >
              Download all briefs
            </a>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </details>
  );
}
