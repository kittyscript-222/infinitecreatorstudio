"use client";
import { useState, useMemo } from "react";
import {
  campaignPack,
  packFiles,
  kinds,
  timecode,
  type Segment,
  type Adaptation,
} from "@/lib/campaign-pack";
import { createDraft } from "./create";
import { costs } from "@/lib/credits";
import type { RequestData } from "@/lib/ai/model";
import { download } from "@/lib/render";
import { reportFailure } from "@/lib/failures";

export default function Pack({
  clips,
  scope,
  ai,
}: {
  clips: Segment[];
  scope: string;
  ai: boolean;
}) {
  const [date, start] = useState(""),
    [items, put] = useState<Adaptation[]>([]),
    [format, filter] = useState(""),
    [note, say] = useState(""),
    [busy, lock] = useState(false);
  const [original, remember] = useState<Segment[]>([]);
  const stale = useMemo(
    () =>
      items.length > 0 && JSON.stringify(original) !== JSON.stringify(clips),
    [clips, items.length, original],
  );
  const [drafts, record] = useState<Record<number, string>>({});
  const [pending, retry] = useState<{ index: number; request: RequestData }>();
  async function adapt(index: number, paid: boolean) {
    if (busy || (pending && pending.index !== index)) return;
    const item = items[index];
    if (!item.approved || item.body.trim().length > 1800) return;
    lock(true);
    say("");
    try {
      const [, workspace, account] = JSON.parse(scope) as [
        string,
        string,
        string | null,
      ];
      const request: RequestData = pending?.request ?? {
        key: crypto.randomUUID(),
        account: account ?? undefined,
        mode: item.kind === "Story" ? "Story" : "Teach",
        story: item.kind === "Story",
        kind:
          item.kind === "Reel"
            ? "reel"
            : item.kind === "Story" || item.kind === "Carousel"
              ? "carousel"
              : "idea",
        direction: { Reel: 1, Carousel: 0, Story: 2, Post: 3, Newsletter: 7 }[
          item.kind
        ],
        topic: item.body.trim(),
        count: 7,
        platform: "Instagram",
        intent: "Grow",
        ai: paid,
      };
      retry({ index, request });
      const reply = await createDraft(workspace, request);
      if ("error" in reply) {
        say(reply.error);
        if (!reply.pending) retry(undefined);
        return;
      }
      record((prev) => ({ ...prev, [index]: reply.result }));
      retry(undefined);
      say("Draft saved. Open it in a new tab to edit and schedule.");
    } catch (error) {
      reportFailure("tools.action", error);
      say(
        "Couldn’t confirm the draft. Retry the same request or check My content.",
      );
    } finally {
      lock(false);
    }
  }
  const approved = items.filter((i) => i.approved).length;
  function patch(i: number, change: Partial<Adaptation>) {
    if (pending?.index === i) return;
    record((prev) => {
      const next = { ...prev };
      delete next[i];
      return next;
    });
    put(
      items.map((item, index) =>
        index === i ? { ...item, approved: false, ...change } : item,
      ),
    );
    say("");
  }
  async function save() {
    lock(true);
    try {
      const { zipSync } = await import("fflate");
      const files = packFiles(items, original);
      if (!files["schedule.csv"]) return say("Approve a dated draft first.");
      download(
        new Blob([new Uint8Array(zipSync(files))], { type: "application/zip" }),
        "campaign-drafts.zip",
      );
      say("Download requested. Check the archive before closing this tab.");
    } catch (error) {
      reportFailure("video.moments", error);
      say("Export failed. Your drafts are still here. Try again.");
    } finally {
      lock(false);
    }
  }
  return (
    <details className="panel">
      <summary>
        Build a campaign from captions
        {items.length ? " · " + approved + " approved" : ""}
      </summary>
      <fieldset disabled={busy} className="fields">
        <p className="hint">
          Turn the checked excerpts into editable text drafts, one per day.
          Longer passages can also make decks and newsletters. Check the wording
          and source context. Changes stay in this tab.
        </p>
        <label>
          First draft date
          <input
            type="date"
            required={false}
            value={date}
            min="2000-01-01"
            max="2099-12-31"
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={
            !!pending ||
            !date ||
            date < "2000-01-01" ||
            date > "2099-12-31" ||
            !clips.some((c) => c.text.trim())
          }
          onClick={() => {
            if (
              items.length &&
              !confirm("Replace your current campaign drafts and approvals?")
            )
              return;
            const list = campaignPack(clips, date);
            remember(clips);
            record({});
            put(list);
            filter("");
            say(list.length ? "" : "Add more caption text to build drafts.");
          }}
        >
          {items.length ? "Rebuild drafts" : "Create campaign drafts"}
        </button>
        {stale && (
          <p role="alert">
            Your clip selection or captions changed. These drafts still refer to
            the previous clips. Export them before rebuilding.
          </p>
        )}
        {items.length > 0 && (
          <>
            <label>
              Review format
              <select value={format} onChange={(e) => filter(e.target.value)}>
                <option value="">All drafts ({items.length})</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {k} ({items.filter((item) => item.kind === k).length})
                  </option>
                ))}
              </select>
            </label>
            {items.map((item, i) =>
              format && format !== item.kind ? null : (
                <details key={i} className="panel">
                  <summary>
                    {item.date} · {item.kind} {item.approved ? "✓" : ""}
                  </summary>
                  <small>
                    Source ·{" "}
                    {item.source
                      .map(
                        (n) =>
                          timecode(original[n].start) +
                          "–" +
                          timecode(original[n].start + original[n].length),
                      )
                      .join(", ")}
                  </small>
                  <label>
                    Draft date
                    <input
                      type="date"
                      value={item.date}
                      onChange={(e) => patch(i, { date: e.target.value })}
                    />
                  </label>
                  <label>
                    Draft {i + 1}
                    <textarea
                      rows={6}
                      value={item.body}
                      onChange={(e) => patch(i, { body: e.target.value })}
                    />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={
                        !item.body.trim() ||
                        !/^\d{4}-\d\d-\d\d$/.test(item.date)
                      }
                      checked={item.approved}
                      onChange={(e) => patch(i, { approved: e.target.checked })}
                    />
                    Approve for export
                  </label>
                  {drafts[i] && (
                    <a
                      target="_blank"
                      rel="noopener"
                      className="blue"
                      href={"/content/" + drafts[i]}
                    >
                      Open saved adaptation ↗
                    </a>
                  )}
                  {item.approved && !drafts[i] && !pending && (
                    <div className="fields">
                      <small>
                        Optional · Send only this text to Studio as an Instagram
                        growth brief. Posts and newsletters create outlines.
                        Scheduling is separate. Claude also receives brand
                        context.
                      </small>
                      {item.body.trim().length > 1800 ? (
                        <small>
                          Shorten this brief to 1,800 characters to adapt it, or
                          export the full text.
                        </small>
                      ) : (
                        <div className="actions-inline">
                          <button
                            type="button"
                            className="secondary small"
                            onClick={() => void adapt(i, false)}
                          >
                            Adapt as a draft · Free
                          </button>
                          {ai && (
                            <button
                              type="button"
                              className="small"
                              onClick={() => void adapt(i, true)}
                            >
                              Adapt with Claude ·{" "}
                              {item.kind === "Post" ||
                              item.kind === "Newsletter"
                                ? costs.idea
                                : costs.carousel}{" "}
                              credits
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </details>
              ),
            )}
            <small>
              Editing clears approval. The ZIP includes approved text and a CSV
              calendar across all formats. Export video separately.
            </small>
            <button
              type="button"
              disabled={!approved}
              onClick={() => void save()}
            >
              Export approved drafts ({approved})
            </button>
          </>
        )}
        {pending && !busy && (
          <button
            type="button"
            onClick={() => void adapt(pending.index, pending.request.ai)}
          >
            Retry draft {pending.index + 1}
          </button>
        )}
        <small role="status">{note}</small>
      </fieldset>
    </details>
  );
}
