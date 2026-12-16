"use client";
import { reportFailure } from "@/lib/failures";
import { useEffect, useState, useRef } from "react";
import type { Campaign } from "@/lib/db/creator-plans";
import type { Week } from "@/lib/week";
export type CloudProps = {
  initial: Campaign[];
  suggested?: string;
  persist: (
    item: Omit<Campaign, "revision"> & { revision?: number },
    remove: boolean,
  ) => Promise<number | undefined>;
};
export default function Cloud({
  initial,
  suggested,
  persist,
  week,
  load,
  busy,
}: CloudProps & { week: Week; load: (w: Week) => void; busy: boolean }) {
  const [items, update] = useState(initial);
  const candidate = items.find((item) => item.id === suggested);
  const [active, select] = useState<Campaign>();
  const [name, title] = useState(""),
    [goal, aim] = useState("");
  const [saving, wait] = useState(false),
    [error, warn] = useState("");
  const [auto, sync] = useState(false);
  const lock = useRef(false);
  const dirty =
    !!active &&
    (active.name !== name.trim() ||
      active.goal !== goal.trim() ||
      JSON.stringify(active.plan) !== JSON.stringify(week));
  // Leave room for PostgreSQL jsonb spacing on the 60 KB campaign column.
  const oversized =
    new TextEncoder().encode(JSON.stringify(week)).length > 58000;
  const valid = !oversized && !!name.trim() && !week.cards.some((c) => c.key);
  async function write(mode: "new" | "edit" | "delete") {
    if (lock.current || busy || (!valid && mode !== "delete")) return;
    if (
      mode === "delete" &&
      !confirm(
        "Delete the cloud campaign? This leaves studio drafts and local copies in place.",
      )
    )
      return;
    lock.current = true;
    wait(true);
    warn("");
    const snapshot = {
      name: name.trim(),
      goal: goal.trim(),
      plan: week,
      id: mode === "new" ? crypto.randomUUID() : active!.id,
      revision: mode === "new" ? undefined : active!.revision,
    };
    try {
      const revision = await persist(snapshot, mode === "delete");
      if (!revision) {
        sync(false);
        warn(
          "Save blocked. Check the selected account, the 50 campaign limit and changes in other tabs. Save a new copy or reload.",
        );
        return;
      }
      const next = { ...snapshot, revision };
      const remaining = items.filter((v) => v.id !== snapshot.id);
      if (mode === "delete") {
        select(undefined);
        update(remaining);
        sync(false);
      } else {
        select(next);
        update([next, ...remaining]);
      }
    } catch (failure) {
      reportFailure("plan.cloud", failure);
      sync(false);
      warn(
        "Couldn’t confirm the save. Reload before retrying to check the cloud version.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (!active || !dirty || !auto || busy || saving || !valid) return;
    const timer = setTimeout(() => void write("edit"), 1500);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    if (!dirty && !saving) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, saving]);
  return (
    <details className="panel" open={!!suggested || undefined}>
      <summary>
        Campaigns · {active?.name || "Save or open a plan"}
        {oversized
          ? " · Shorten briefs to save"
          : saving
            ? " · Saving…"
            : dirty
              ? " · Unsaved"
              : active
                ? " · Saved"
                : ""}
      </summary>
      <fieldset disabled={saving || busy} className="fields mt-4">
        {candidate && !active && (
          <div className="inset fields">
            <strong>
              {candidate.name} · {candidate.plan.cards.length} briefs
            </strong>
            <p>{candidate.goal}</p>
            <button
              type="button"
              onClick={() => {
                if (
                  (week.cards.length ||
                    week.topic ||
                    week.voice ||
                    week.offer) &&
                  !confirm(
                    "Replace the working plan with this campaign? Saved drafts stay in the studio.",
                  )
                )
                  return;
                sync(false);
                warn("");
                select(candidate);
                title(candidate.name);
                aim(candidate.goal);
                load(candidate.plan);
              }}
            >
              Open client campaign
            </button>
          </div>
        )}
        <p>
          Private to your login, workspace and selected account. Save the
          campaign briefs, dates, offer, voice preferences and links to drafts.
          Studio drafts remain shared. Raw files and recordings stay on this
          device.
        </p>
        <label>
          Open campaign
          <select
            value={active?.id || ""}
            onChange={(e) => {
              const next = items.find((i) => i.id === e.target.value);
              if (
                !next ||
                !confirm(
                  "Replace the open plan with this cloud version? This also updates your browser copy if enabled.",
                )
              )
                return;
              sync(false);
              warn("");
              select(next);
              title(next.name);
              aim(next.goal);
              load(next.plan);
            }}
          >
            <option disabled value="">
              Choose a saved plan
            </option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · v{i.revision}
              </option>
            ))}
          </select>
        </label>
        <div className="pair">
          <label>
            Campaign name
            <input
              value={name}
              maxLength={100}
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <label>
            Goal
            <input
              value={goal}
              maxLength={240}
              onChange={(e) => aim(e.target.value)}
              placeholder="Book five workshop calls"
            />
          </label>
        </div>
        <div className="actions-inline">
          {active && (
            <button disabled={!dirty || !valid} onClick={() => write("edit")}>
              Save changes
            </button>
          )}
          <button
            className="secondary"
            disabled={!valid || items.length >= 50}
            onClick={() => write("new")}
          >
            {active ? "Save as new campaign" : "Save campaign"}
          </button>
          {active && (
            <button className="secondary" onClick={() => write("delete")}>
              Delete cloud copy
            </button>
          )}
        </div>
        {active && (
          <label className="check">
            <input
              type="checkbox"
              checked={auto}
              onChange={(e) => sync(e.target.checked)}
            />
            Autosave this campaign while this page is open
          </label>
        )}
        {oversized && (
          <p role="alert">
            This plan exceeds the cloud size limit. Shorten long excerpts or
            split the campaign before saving.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    </details>
  );
}
