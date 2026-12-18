"use client";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  campaignPack,
  packFiles,
  kinds,
  timecode,
  type Segment,
  type Adaptation,
} from "@/lib/campaign-pack";
import { voiceCampaign } from "@/lib/voice-campaign";
import { mixTargets, studioMix } from "@/lib/campaign-studio";
import { campaignContext, checkVoice } from "@/app/ask";
import {
  campaignReview,
  arrange,
  initial,
  day,
  recover,
  adaptationSettings,
  type Strategy,
} from "@/lib/campaign-plan";
import { createDraft } from "./create";
import { costs } from "@/lib/credits";
import { platform, type RequestData } from "@/lib/ai/model";
import { download } from "@/lib/render";
import { reportFailure } from "@/lib/failures";

export default function Pack({
  clips,
  voice = false,
  scope,
  ai,
}: {
  clips: Segment[];
  voice?: boolean;
  scope: string;
  ai: boolean;
}) {
  const [date, start] = useState(""),
    [items, put] = useState<Adaptation[]>([]),
    [format, filter] = useState(""),
    [note, say] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    const today = new Date();
    start(
      new Date(+today - today.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10),
    );
  }, []);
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
    const next = { ...plan, ...change };
    const changed =
      next.avatarId !== plan.avatarId || next.offerId !== plan.offerId;
    const keep = changed
      ? items.filter((i) => i.kind !== "Conversation" && i.kind !== "Promotion")
      : items;
    if (keep.length !== items.length) {
      if (
        !confirm(
          "Changing the audience or offer removes conversation and promotion drafts, including edits, and clears all approvals. Continue?",
        )
      )
        return;
      filter("");
    } else if (
      items.some((i) => i.approved) &&
      !confirm(
        "Changing the brief clears export approvals. Keep your text and continue?",
      )
    )
      return;
    configure({ ...plan, ...change });
    put(keep.map((i) => ({ ...i, approved: false })));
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
      search("");
      selectStatus("");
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
      (((plan.intent === "Sell" || item.kind === "Promotion") && !offer) ||
        (plan.avatarId && !reader))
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
        direction: {
          Reel: 1,
          Carousel: 0,
          Story: 2,
          Post: 3,
          Newsletter: 7,
          Conversation: 3,
          Promotion: 3,
        }[item.kind],
        topic: item.body.trim(),
        count: 7,
        ...adaptationSettings(plan),
        ...(item.kind === "Promotion" ? { intent: "Sell" as const } : {}),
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
  const { notes, repeats } = useMemo(() => campaignReview(items), [items]);
  const panels = useRef(new Map<number, HTMLDetailsElement>());
  const [query, search] = useState("");
  const [status, selectStatus] = useState("");
  const matches = items.flatMap((item, i) =>
    (!format || item.kind === format) &&
    (!status ||
      (status === "flag"
        ? notes[i].length > 0
        : item.approved === (status === "approved"))) &&
    item.body.toLowerCase().includes(query.trim().toLowerCase())
      ? [i]
      : [],
  );
  function jump(i: number) {
    const el = panels.current.get(i);
    if (!el) return;
    el.open = true;
    el.querySelector("summary")?.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center" });
  }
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
    if (
      items.some(
        (item, i) => item.approved && repeats[i].some((j) => items[j].approved),
      ) &&
      !confirm(
        "Two or more approved drafts in the same format repeat much of their copy. Export them together?",
      )
    )
      return;
    lock(true);
    try {
      const { zipSync } = await import("fflate");
      const files = packFiles(items, original, plan, voice);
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
    <details className="panel" open={voice || undefined}>
      <summary>
        {voice ? "Voice campaign" : "Build a campaign from captions"}
        {items.length ? " · " + approved + " approved" : ""}
      </summary>
      <fieldset disabled={busy} className="fields">
        <p className="hint">
          {voice
            ? "Build up to three reel scripts, two carousels, five stories, a newsletter and three conversation starters. Choose Sell and an offer to add a promotion. Short notes yield fewer drafts."
            : "Turn checked excerpts into a rotating mix of formats."}{" "}
          Longer passages can also make decks and newsletters. Check the wording
          and source context. Save a device copy before closing this tab.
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
                {platform.map((x) => (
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
                .filter(
                  (x) =>
                    (x.status === "test" || x.status === "repeated") &&
                    x.label.startsWith(plan.platform + " ·"),
                )
                .slice(0, 2)
                .map((x) => (
                  <p key={x.label + x.name}>
                    {x.label} · Median {guide.goal.toLowerCase()} per reach with{" "}
                    {x.name} in the title was {x.a.toFixed(1)}% ({x.withCount}{" "}
                    posts) versus {x.b.toFixed(1)}% without ({x.withoutCount}{" "}
                    posts). Test one change at a time.
                  </p>
                ))}
              {!guide.experiments.some(
                (x) =>
                  (x.status === "test" || x.status === "repeated") &&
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
            (voice &&
              (clips.length > 200 || (plan.intent === "Sell" && !offer))) ||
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
            const list = voice
              ? voiceCampaign(clips, date, plan, offer?.name)
              : arrange(campaignPack(clips, date), date, plan);
            review({});
            remember(clips);
            record({});
            put(list);
            filter("");
            search("");
            selectStatus("");
            say(
              list.length
                ? voice
                  ? list.length +
                    " drafts from your words. Check each passage before approving. Nothing has been sent or scheduled."
                  : ""
                : "Add more source text to build drafts.",
            );
          }}
        >
          {items.length ? "Rebuild drafts" : "Create campaign drafts"}
        </button>
        {!voice && (
          <section className="inset fields">
            <h3>One recording, a full campaign</h3>
            {guide && (
              <small>
                Clip order considers the selected reader, offer and{" "}
                {
                  guide.leaders.filter((p) => p.platform === plan.platform)
                    .length
                }{" "}
                strong past posts on {plan.platform}. Your interview notes stay
                out of the excerpts.
              </small>
            )}
            <p>
              Build up to 10 reel scripts, 5 carousels, 3 newsletters, 10
              stories and 5 conversation starters from distinct clips. Choose
              Sell and load an offer to include up to 3 promotions. Review every
              excerpt before export.
            </p>
            <button
              type="button"
              className="secondary"
              disabled={
                !!pending ||
                !day.safeParse(date).success ||
                date > "2099-12-31" ||
                !clips.some((c) => c.text.trim()) ||
                (plan.intent === "Sell" && !offer) ||
                !!(plan.avatarId && !reader)
              }
              onClick={() => {
                if (
                  items.length &&
                  !confirm(
                    "Replace current drafts and approvals with a fresh campaign?",
                  )
                )
                  return;
                const mix = studioMix(
                  clips,
                  date,
                  plan,
                  reader,
                  plan.intent === "Sell" ? offer?.name : undefined,
                  guide?.leaders
                    .filter((p) => p.platform === plan.platform)
                    .map((p) => p.title),
                );
                if (!mix.length) {
                  say("Add captions with at least one complete thought.");
                  return;
                }
                review({});
                remember(clips);
                record({});
                put(mix);
                filter("");
                search("");
                selectStatus("");
                say(
                  "Built " +
                    mix.length +
                    " drafts. Short or repeated passages can reduce the mix. Nothing has been sent or scheduled.",
                );
              }}
            >
              Build full campaign · Free
            </button>
            {items.length > 0 && (
              <div className="actions-inline">
                {Object.keys(mixTargets).map((k) => {
                  const n = items.filter((i) => i.kind === k).length;
                  return n ? (
                    <button
                      type="button"
                      className="secondary small"
                      key={k}
                      aria-pressed={format === k}
                      onClick={() => {
                        filter(format === k ? "" : k);
                        search("");
                        selectStatus("");
                      }}
                    >
                      {k} · {n}
                    </button>
                  ) : null;
                })}
              </div>
            )}
          </section>
        )}
        {stale && (
          <p role="alert">
            Your clip selection or captions changed. These drafts still refer to
            the previous clips. Export them before rebuilding.
          </p>
        )}
        {items.length > 0 && (
          <>
            <div className="inset fields">
              <strong>
                Campaign review · {approved} of {items.length} approved
              </strong>
              <progress
                aria-label="Campaign approvals"
                value={approved}
                max={items.length}
              />
              <div className="pair">
                <label>
                  Review format
                  <select
                    value={format}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All drafts ({items.length})</option>
                    {kinds.map((k) => (
                      <option key={k} value={k}>
                        {k} ({items.filter((item) => item.kind === k).length})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Review queue
                  <select
                    value={status}
                    onChange={(e) => selectStatus(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    <option value="flag">
                      Needs attention ({notes.filter((n) => n.length).length})
                    </option>
                    <option value="open">
                      Awaiting approval ({items.length - approved})
                    </option>
                    <option value="approved">Approved ({approved})</option>
                  </select>
                </label>
              </div>
              <label>
                Find a draft
                <input
                  type="search"
                  placeholder="Search the copy"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <small role="status">
                {matches.length} {matches.length === 1 ? "match" : "matches"} ·
                Jump to a draft below. The full campaign stays in order.
              </small>
              <div className="actions-inline">
                {matches.map((i) => (
                  <button
                    type="button"
                    className="small secondary"
                    key={i}
                    onClick={() => jump(i)}
                  >
                    #{i + 1} {items[i].kind}
                    {items[i].approved ? " ✓" : ""}
                    {notes[i].length ? " · Check" : ""}
                  </button>
                ))}
              </div>
            </div>
            {items.map((item, i) => (
              <details
                ref={(el) => {
                  if (el) panels.current.set(i, el);
                  else panels.current.delete(i);
                }}
                key={i}
                className="panel"
              >
                <summary>
                  #{i + 1} · {item.date} · {item.kind}{" "}
                  {item.approved ? "✓" : ""}
                  {notes[i].length ? " · Check" : ""}
                </summary>
                {notes[i].map((note) => (
                  <small key={note}>{note}</small>
                ))}
                {repeats[i].map((j) => (
                  <button
                    type="button"
                    className="secondary small"
                    key={j}
                    onClick={() => jump(j)}
                  >
                    Compare with draft {j + 1}
                  </button>
                ))}
                <small>
                  Source ·{" "}
                  {item.source
                    .map((n) =>
                      voice
                        ? "Passage " + (n + 1)
                        : timecode(original[n].start) +
                          "–" +
                          timecode(original[n].start + original[n].length),
                    )
                    .join(", ")}
                </small>
                {voice && (
                  <details>
                    <summary>Read original passages</summary>
                    {item.source.map((n) => (
                      <p key={n}>
                        {n + 1} · {original[n].text}
                      </p>
                    ))}
                  </details>
                )}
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
                  Checks this draft against Studio guidance without spending AI
                  credits. Verify factual claims separately.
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
                            {[
                              "Post",
                              "Newsletter",
                              "Conversation",
                              "Promotion",
                            ].includes(item.kind)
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
            ))}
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
