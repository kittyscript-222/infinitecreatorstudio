"use client";
import { useState } from "react";
import Link from "next/link";
import { askStudio, checkVoice } from "./ask";
import { reportFailure } from "@/lib/failures";
import type { Brief } from "@/lib/briefing";
import type { Draft } from "@/lib/ai/model";
import styles from "./briefing.module.css";
type Scope = { workspace: string; account?: string };
export function Briefing({
  workspace,
  account,
  member,
  prepare,
}: { member: boolean; prepare?: (topic: string) => void } & Scope) {
  const [question, ask] = useState(""),
    [minutes, setMinutes] = useState(30),
    [busy, wait] = useState(false),
    [response, set] = useState<Brief | string>();
  async function run(prompt: string) {
    if (busy) return;
    ask(prompt);
    wait(true);
    set(undefined);
    try {
      set(await askStudio({ workspace, account, minutes, question: prompt }));
    } catch (error) {
      reportFailure("studio.ask", error);
      set("Couldn’t reach the studio. Try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className={styles.box}>
      <div className="eyebrow">Workspace insights · Free</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(question);
        }}
      >
        <label>
          Ask about this account
          <input
            type="search"
            value={question}
            minLength={2}
            maxLength={240}
            disabled={busy}
            required
            placeholder="How has engagement changed?"
            onChange={(e) => ask(e.target.value)}
          />
        </label>
        <div className={styles.actions}>
          <button disabled={busy} className="small">
            {busy ? "Checking…" : "Ask studio"}
          </button>
          <label>
            Time available{" "}
            <select
              style={{ width: "auto" }}
              value={minutes}
              disabled={busy}
              onChange={(e) => setMinutes(Number(e.target.value))}
            >
              {[10, 30, 60].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>
      <div className={styles.actions}>
        {[
          "Plan my day",
          "Calendar",
          "Engagement",
          "Best posts",
          "Objections",
          ...(member ? [] : ["Sales", "Clients"]),
        ].map((p) => (
          <button
            key={p}
            className="secondary small"
            type="button"
            disabled={busy}
            aria-pressed={p === question}
            onClick={() => void run(p)}
          >
            {p}
          </button>
        ))}
      </div>
      <p className="hint">
        Uses saved studio data and built-in rules. No AI credits or publishing.
      </p>
      <div aria-live="polite" className={styles.rows}>
        {typeof response === "string"
          ? response
          : response && (
              <>
                <h3>{response.title}</h3>
                <p>{response.note}</p>
                {response.steps.map((step, i) => (
                  <article key={i}>
                    <Link href={step.href}>{step.title} →</Link>
                    <p>{step.detail}</p>
                    <div className={styles.actions}>
                      <small>{step.minutes} min</small>
                      {prepare && step.topic && (
                        <button
                          type="button"
                          className="secondary small"
                          onClick={() => prepare(step.topic!)}
                        >
                          Use in a draft
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </>
            )}
      </div>
    </div>
  );
}
export function VoiceCheck({
  workspace,
  account,
  draft,
}: { draft: Draft } & Scope) {
  const [busy, wait] = useState(false),
    [answer, show] = useState<{ key: string; items: string[] }>();
  const { lines, caption, avatarId } = draft;
  const key = JSON.stringify([workspace, account, lines, caption, avatarId]);
  return (
    <div className={styles.box}>
      <strong>Voice & reader check</strong>
      <p>
        Check for generic phrases, absolute claims and missed objections. Reader
        prompts are simulated from the selected profile.
      </p>
      <button
        type="button"
        disabled={busy}
        className="secondary small"
        onClick={async () => {
          wait(true);
          try {
            show({
              key,
              items: await checkVoice({
                workspace,
                account,
                lines,
                caption,
                avatarId,
              }),
            });
          } catch (e) {
            reportFailure("studio.ask", e);
            show({ key, items: ["Connection interrupted. Try again."] });
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? "Reviewing…" : "Check current copy · Free"}
      </button>
      {answer?.key === key && (
        <ul aria-live="polite">
          {answer.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
