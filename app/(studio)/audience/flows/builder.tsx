"use client";
import { useState, useTransition } from "react";
import Filters from "../rules";
import type { Plan } from "@/lib/commerce/plans-email";
import { useRouter } from "next/navigation";
import { reportFailure } from "@/lib/failures";
const blank = (day: number) => ({ day, subject: "", body: "" });
export default function Builder({
  initial,
  segments,
  tags,
  save,
}: {
  initial: Pick<Plan, "name" | "settings" | "steps">;
  segments: React.ComponentProps<typeof Filters>["segments"];
  tags: string[];
  save: (value: unknown) => Promise<string | undefined>;
}) {
  const [data, set] = useState(initial),
    [error, warn] = useState(""),
    [busy, start] = useTransition(),
    router = useRouter();
  const flow = data.steps.length > 0;
  return (
    <form
      className="panel fields"
      onSubmit={(e) => {
        e.preventDefault();
        warn("");
        start(async () => {
          try {
            const id = await save(data);
            if (id) {
              router.push("/audience/flows?saved=" + id + "#review");
              router.refresh();
            } else
              warn(
                "Check tags and send days, or reload if this draft changed.",
              );
          } catch (e) {
            reportFailure("audience.campaign", e);
            warn("Save unconfirmed. Check your saved items before retrying.");
          }
        });
      }}
    >
      <h2>{flow ? "Build a flow" : "Save a segment"}</h2>
      <label>
        {flow ? "Flow name" : "Segment name"}
        <input
          required
          maxLength={80}
          value={data.name}
          onChange={(e) => set({ ...data, name: e.target.value })}
          placeholder={flow ? "Workshop follow-up" : "Workshop leads"}
        />
      </label>
      <Filters
        value={data.settings}
        change={(settings) => set({ ...data, settings })}
        segments={flow ? segments : []}
        tags={tags}
      />
      <p className="hint">
        Customers have a paid, unrevoked order. Prospects have never purchased.
        Leave both tags blank to include the whole group.
      </p>
      {flow && (
        <p>
          Start on day 0. Space emails at least two days apart. Use{" "}
          {"{{first_name}}"} to greet each reader.
        </p>
      )}
      {data.steps.map((step, i) => {
        const change = (patch: Partial<typeof step>) =>
          set({
            ...data,
            steps: data.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)),
          });
        return (
          <section className="inset fields" key={i}>
            <div className="row">
              <strong>
                Email {i + 1} · {i ? "Day " + step.day : "At start"}
              </strong>
              {i > 0 && data.steps.length > 2 && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    set({
                      ...data,
                      steps: data.steps.filter((_, j) => j !== i),
                    })
                  }
                >
                  Remove email {i + 1}
                </button>
              )}
            </div>
            {i > 0 && (
              <label>
                Days after start
                <input
                  type="number"
                  required
                  min={data.steps[i - 1].day + 2}
                  max={89}
                  value={step.day || ""}
                  onChange={(e) => change({ day: Number(e.target.value) })}
                />
              </label>
            )}
            <label>
              Subject {i + 1}
              <input
                required
                maxLength={140}
                value={step.subject}
                onChange={(e) => change({ subject: e.target.value })}
              />
            </label>
            <label>
              Message {i + 1}
              <textarea
                required
                rows={5}
                maxLength={10000}
                value={step.body}
                onChange={(e) => change({ body: e.target.value })}
              />
            </label>
          </section>
        );
      })}
      {flow && data.steps.length < 6 && (
        <button
          className="secondary"
          disabled={data.steps.at(-1)!.day > 87}
          type="button"
          onClick={() =>
            set({
              ...data,
              steps: [...data.steps, blank(data.steps.at(-1)!.day + 2)],
            })
          }
        >
          + Add email
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy}>
        {busy ? "Saving…" : flow ? "Save flow for review" : "Save segment"}
      </button>
    </form>
  );
}
