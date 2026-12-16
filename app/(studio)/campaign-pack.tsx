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
import { campaignContext, checkVoice } from "@/app/ask";
import {
  arrange,
  initial,
  day,
  recover,
  adaptationSettings,
  type Strategy,
} from "@/lib/campaign-plan";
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
  const [plan, configure] = useState<Strategy>(initial);
  const [guide, show] =
    useState<Awaited<ReturnType<typeof campaignContext>>["data"]>();
  const [feedback, review] = useState<Record<number, string[]>>({});
  const storage = "ics:campaign:1:" + scope;
  const [, workspace, account] = JSON.parse(scope) as [
    string,
    string,
    string | null,
  ];
  const reader = guide?.people.find(
    (p) =>
      p.id ===
      (plan.avatarId ??
        guide?.offers.find((o) => o.id === plan.offerId)?.avatarId),
  );
  const offer = guide?.offers.find((p) => p.id === plan.offerId);
  function revise(change: Partial<Strategy>) {
    if (pending) return;
    if (
      items.some((i) => i.approved) &&
      !confirm(
        "Changing the brief clears export approvals. Keep your text and continue?",
      )
    )
      return;
    configure({ ...plan, ...change });
    put(items.map((i) => ({ ...i, approved: false })));
    record({});
    review({});
    say("");
  }
  async function guidance() {
    lock(true);
    try {
      const result = await campaignContext({
        workspace,
        account: account ?? undefined,
      });
      if (result.data) {
        show(result.data);
        say("");
      } else say(result.error);
    } catch (error) {
      reportFailure("tools.action", error);
      say("Couldn’t load guidance. Try again.");
    } finally {
      lock(false);
    }
  }
  async function audit(index: number) {
    lock(true);
    try {
      const body = items[index].body.trim();
      const parts = body.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
      const lines = parts.slice(0, 10).map((p) => p.slice(0, 500));
      const rest = parts
        .flatMap((p, i) => (i < 10 ? p.slice(500) : p))
        .filter(Boolean)
        .join(" ");
      const results = await checkVoice({
        workspace,
        account: account ?? undefined,
        avatarId: reader?.id ?? plan.avatarId,
        network: plan.platform,
        kind:
          items[index].kind === "Reel"
            ? "reel"
            : items[index].kind === "Carousel"
              ? "carousel"
              : undefined,
        lines,
        caption: rest.slice(0, 2500),
      });
      review((prev) => ({
        ...prev,
        [index]: [
          ...results,
          ...(rest.length > 2500 ? ["Long text was partially checked."] : []),
        ],
      }));
    } catch (error) {
      reportFailure("tools.action", error);
      say("Couldn’t check the draft. Try again.");
    } finally {
      lock(false);
    }
  }
  function snapshot(action: "save" | "open" | "clear") {
    try {
      if (action === "clear") {
        if (
          confirm("Remove this profile’s saved campaign from this browser?")
        ) {
          localStorage.removeItem(storage);
          say("Device copy removed.");
        }
        return;
      }
      if (action === "save") {
        const copy = recover({
          version: 1,
          start: date,
          strategy: plan,
          original,
          items,
        });
        if (
          localStorage.getItem(storage) &&
          !confirm(
            "Replace the campaign saved on this device for this profile?",
          )
        )
          return;
        localStorage.setItem(storage, JSON.stringify(copy));
        say("Device copy saved. Save again after making changes.");
        return;
      }
      const raw = localStorage.getItem(storage);
      if (!raw)
        return say("No campaign saved in this browser for this profile.");
      const copy = recover(JSON.parse(raw));
      if (
        items.length &&
        !confirm("Replace your open drafts with the saved campaign?")
      )
        return;
      start(copy.start);
      remember(copy.original);
      configure(copy.strategy);
      put(copy.items);
      filter("");
      record({});
      review({});
      say(
        "Restored text and timing. Review again before exporting. Check existing Studio drafts before adapting again.",
      );
    } catch (error) {
      reportFailure("video.moments", error);
      say(
        "Device copy unavailable. Check dates and browser storage, or export your approved drafts.",
      );
    }
  }
  async function adapt(index: number, paid: boolean) {
    if (busy || (pending && pending.index !== index)) return;
    const item = items[index];
    if (!item.approved || item.body.trim().length > 1800) return;
    if (
      !pending &&
      ((plan.intent === "Sell" && !offer) || (plan.avatarId && !reader))
    )
      return say(
        "Load guidance and choose an available offer or reader before adapting.",
      );
    lock(true);
    say("");
    try {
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
        ...adaptationSettings(plan),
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
    review((prev) => ({ ...prev, [i]: [] }));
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
      const files = packFiles(items, original, plan);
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
          Turn checked excerpts into a rotating mix of formats. Longer passages
          can also make decks and newsletters. Check the wording and source
          context. Save a device copy before closing this tab.
        </p>
        <fieldset className="fields inset" disabled={!!pending}>
          <legend>Campaign brief</legend>
          <div className="actions-inline">
            <label>
              Objective
              <select
                value={plan.intent}
                onChange={(e) =>
                  revise({
                    intent: e.target.value as Strategy["intent"],
                    offerId: undefined,
                  })
                }
              >
                {["Grow", "Brand", "Sell"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Adaptation platform
              <select
                value={plan.platform}
                onChange={(e) =>
                  revise({ platform: e.target.value as Strategy["platform"] })
                }
              >
                {["Instagram", "TikTok", "YouTube"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Drafts per week
              <select
                value={plan.cadence}
                onChange={(e) =>
                  revise({
                    cadence: Number(e.target.value) as Strategy["cadence"],
                  })
                }
              >
                {[2, 3, 5, 7].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          </div>
          <small>
            The objective sets the first format and guides adaptations. Change
            cadence or start date and select Reflow to update existing dates.
          </small>
          <button type="button" className="secondary" onClick={guidance}>
            {guide
              ? "Refresh guidance"
              : "Load readers, offers and account insights"}
          </button>
          {plan.intent === "Sell" && !offer && (
            <small>
              Choose an active offer to adapt sales drafts in Studio.
            </small>
          )}
          {guide && (
            <>
              {plan.intent === "Sell" && (
                <label>
                  Offer
                  <select
                    value={plan.offerId ?? ""}
                    onChange={(e) =>
                      revise({
                        offerId: e.target.value || undefined,
                        avatarId:
                          guide.offers.find((o) => o.id === e.target.value)
                            ?.avatarId ?? undefined,
                      })
                    }
                  >
                    <option value="">Choose an offer</option>
                    {guide.offers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Reader
                <select
                  value={plan.avatarId ?? ""}
                  onChange={(e) =>
                    revise({ avatarId: e.target.value || undefined })
                  }
                >
                  <option value="">Default reader</option>
                  {guide.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {reader && (
                <div>
                  <strong>In their words</strong>
                  <p>{reader.phrase}</p>
                  {reader.objection && (
                    <p>
                      {reader.objection.concern} → {reader.objection.answer}
                    </p>
                  )}
                </div>
              )}
              {guide.patterns.map((p) => (
                <p key={p.note}>
                  {p.note} · {p.count} of {p.total} edited openings
                </p>
              ))}
              {guide.experiments
                .filter((x) => x.label.startsWith(plan.platform + " ·"))
                .slice(0, 2)
                .map((x) => (
                  <p key={x.label + x.name}>
                    {x.label} · Median {guide.goal.toLowerCase()} per reach with{" "}
                    {x.name} in the title was {x.a.toFixed(1)}% ({x.withCount}{" "}
                    posts) versus {x.b.toFixed(1)}% without ({x.withoutCount}{" "}
                    posts). Test one change at a time.
                  </p>
                ))}
              {!guide.experiments.some((x) =>
                x.label.startsWith(plan.platform + " ·"),
              ) && (
                <small>
                  More comparable posts are needed to test opening patterns on{" "}
                  {plan.platform}.
                </small>
              )}
            </>
          )}
          <small>
            Device copies contain private text and timestamps. Anyone with
            browser storage access can read them. Approvals and media are
            excluded.
          </small>
          <div className="actions-inline">
            {!!items.length && (
              <button
                type="button"
                className="secondary"
                onClick={() => snapshot("save")}
              >
                Save device copy
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => snapshot("open")}
            >
              Resume campaign
            </button>
            <button
              type="button"
              className="bare"
              onClick={() => snapshot("clear")}
            >
              Forget device copy
            </button>
          </div>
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
          {items.length > 0 && (
            <button
              type="button"
              className="secondary"
              disabled={!day.safeParse(date).success || date > "2099-12-31"}
              onClick={() => {
                if (
                  confirm(
                    "Reorder drafts and replace dates? Text stays intact and approvals reset.",
                  )
                ) {
                  put(arrange(items, date, plan));
                  record({});
                  review({});
                  say(
                    "Dates updated. Previously saved Studio drafts remain unchanged.",
                  );
                }
              }}
            >
              Reflow dates and formats
            </button>
          )}
        </fieldset>
        <button
          type="button"
          disabled={
            !!pending ||
            !day.safeParse(date).success ||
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
            const list = arrange(campaignPack(clips, date), date, plan);
            review({});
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
                      aria-label={"Draft " + (i + 1)}
                      rows={6}
                      value={item.body}
                      onChange={(e) => patch(i, { body: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!item.body.trim()}
                    onClick={() => audit(i)}
                  >
                    Check voice and claims
                  </button>
                  <small>
                    Checks this draft against Studio guidance without spending
                    AI credits. Verify factual claims separately.
                  </small>
                  <div role="status">
                    {feedback[i]?.map((line, j) => (
                      <p key={j}>{line}</p>
                    ))}
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={
                        !item.body.trim() || !day.safeParse(item.date).success
                      }
                      checked={item.approved}
                      onChange={(e) => patch(i, { approved: e.target.checked })}
                    />
                    Approve for export
                  </label>
                  {drafts[i] && (
                    <div className="actions-inline">
                      <a
                        target="_blank"
                        rel="noopener"
                        className="blue"
                        href={"/content/" + drafts[i]}
                      >
                        Open saved adaptation ↗
                      </a>
                      {(item.kind === "Reel" ||
                        item.kind === "Carousel" ||
                        item.kind === "Story") && (
                        <a
                          className="blue"
                          target="_blank"
                          rel="noopener"
                          href={
                            "/planner?" +
                            new URLSearchParams({
                              piece: drafts[i],
                              date: item.date,
                            })
                          }
                        >
                          Review in Planner · {item.date} ↗
                        </a>
                      )}
                    </div>
                  )}
                  {item.approved && !drafts[i] && !pending && (
                    <div className="fields">
                      <small>
                        Optional · Send only this text to Studio as a{" "}
                        {plan.platform} · {plan.intent} brief. Posts and
                        newsletters create outlines. Scheduling is separate.
                        Claude also receives brand context.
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
