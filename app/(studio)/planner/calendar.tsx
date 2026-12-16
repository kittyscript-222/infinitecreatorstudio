"use client";
import MonthCheck from "./month-check";
import { reportFailure, withReference } from "@/lib/failures";
import StudioEmpty from "@/app/studio-empty";
import { overlap } from "@/lib/planner-slots";
import styles from "./agenda.module.css";
import { useEffect, useState, useSyncExternalStore, useMemo } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { plannerExport } from "@/lib/planner-export";
import { download } from "@/lib/render";
import { peak, local } from "@/lib/calendar";
import { paths } from "@/lib/ai/model";
import type { planning } from "@/lib/db/planning";
import Link from "next/link";
type Db = ReturnType<typeof planning>;
type Item = Awaited<ReturnType<Db["backlog"]>>[number];
const query = "(max-width: 760px)";
function subscribe(listener: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const reviewLabels: Record<string, string> = {
  approved: "Approved",
  changes: "Changes requested",
  review: "In review",
  draft: "Draft",
};
function focusPlan() {
  const form = document.getElementById("plan-post");
  form?.scrollIntoView({ block: "center" });
  form
    ?.querySelector<HTMLInputElement>('input[type="date"]')
    ?.focus({ preventScroll: true });
}
type MonthLoader = (
  month: string,
  after?: string,
) => ReturnType<Db["monthPage"]>;
function useSchedule(base: Item[], month: string, load: MonthLoader) {
  const [attempt, retry] = useState(0);
  const [page, setPage] = useState<{
    base: Item[];
    attempt: number;
    month: string;
    rows: Item[];
    error?: string;
  }>();
  const large = base.length === 500;
  useEffect(() => {
    if (!large) return;
    let cancelled = false;
    async function read() {
      const rows: Item[] = [];
      try {
        let after: string | undefined;
        do {
          const batch = await load(month, after);
          if (cancelled) return;
          rows.push(...batch.rows);
          after = batch.after;
        } while (after);
        setPage({ base, attempt, month, rows });
      } catch (error) {
        if (!cancelled)
          setPage({
            base,
            attempt,
            month,
            rows: [],
            error: withReference(
              "Could not load the full schedule. Check your account and retry.",
              reportFailure("planner.month", error),
            ),
          });
      }
    }
    void read();
    return () => {
      cancelled = true;
    };
  }, [large, base, month, load, attempt]);
  const active =
    page?.base === base && page.month === month && page.attempt === attempt
      ? page
      : undefined;
  return {
    ready: !large || (!!active && !active.error),
    rows: active?.rows,
    error: active?.error,
    retry: () => retry((n) => n + 1),
  };
}
export default function Calendar({
  items: base,
  loadMonth,
  initial,
  chosen,
  rows,
  move,
  today,
}: {
  items: Item[];
  loadMonth: MonthLoader;
  initial?: string;
  chosen?: string;
  rows: Awaited<ReturnType<Db["stats"]>>;
  move: (
    key: string,
    version: number,
    prior: Date | null,
    slot: string,
    zone: string,
    acknowledged: string[],
  ) => Promise<string>;
  today: Date;
}) {
  const starting = initial
    ? base.find((a) => a.id === initial)
    : (base.find((a) => !a.scheduledFor) ?? base[0]);
  const supportedZones = Intl.supportedValuesOf("timeZone");
  const savedZone =
    starting?.scheduledFor &&
    starting.zone &&
    supportedZones.includes(starting.zone)
      ? starting.zone
      : "UTC";
  const slot =
    chosen && !starting?.scheduledFor
      ? chosen
      : starting?.scheduledFor
        ? local(starting.scheduledFor, savedZone)
        : "";
  const [zone, setZone] = useState(savedZone),
    [month, view] = useState(
      Temporal.PlainDate.from(
        (starting?.scheduledFor
          ? slot
          : chosen || slot || local(today, "UTC")
        ).slice(0, 10),
      ).with({
        day: 1,
      }),
    ),
    [selected, pick] = useState(starting?.id),
    [time, setTime] = useState(slot.slice(11, 16)),
    [date, setDate] = useState(slot.slice(0, 10)),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
  const [inspect, check] = useState(false);
  const monthKey = month.toString().slice(0, 7);
  const schedule = useSchedule(base, monthKey, loadMonth);
  const [pinned, pin] = useState<Item>();
  const items = useMemo(() => {
    if (base.length < 500) return base;
    const unique = new Map(base.map((item) => [item.id, item]));
    if (pinned && pinned.id === selected && !unique.has(pinned.id))
      unique.set(pinned.id, pinned);
    for (const row of schedule.rows ?? []) unique.set(row.id, row);
    return Array.from(unique.values());
  }, [base, schedule.rows, pinned, selected]);
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
  const [mode, setMode] = useState<"Agenda" | "Month">();
  const agenda = (mode ?? (narrow ? "Agenda" : "Month")) === "Agenda";
  const [filter, search] = useState("");
  const unscheduled = items.filter((a) => !a.scheduledFor);
  const matches = unscheduled.filter((a) =>
    [a.title, a.kind, a.platform, a.intent]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  const scheduled = schedule.rows ?? base;
  const days = useMemo(() => {
    const byDate = new Map<string, Item[]>();
    for (const item of scheduled
      .filter((a) => a.scheduledFor)
      .sort((a, b) => Number(a.scheduledFor) - Number(b.scheduledFor))) {
      const day = local(item.scheduledFor!, zone).slice(0, 10);
      if (!byDate.has(day)) byDate.set(day, []);
      byDate.get(day)!.push(item);
    }
    return byDate;
  }, [scheduled, zone]);
  const current = items.find((a) => a.id === selected);
  if (initial && !starting)
    return (
      <StudioEmpty
        icon="planner"
        title="This draft is unavailable"
        actions={
          <Link className="blue" href="/planner">
            Show my calendar →
          </Link>
        }
      >
        Check the selected account or choose another saved draft.
      </StudioEmpty>
    );
  function choose(id: string) {
    const item = items.find((a) => a.id === id);
    const value = item?.scheduledFor ? local(item.scheduledFor, zone) : "";
    pin(item);
    pick(id);
    say("");
    setDate(value.slice(0, 10));
    setTime(value.slice(11, 16));
    if (value)
      view(Temporal.PlainDate.from(value.slice(0, 10)).with({ day: 1 }));
  }
  const best = current && peak(rows, zone, current.platform);

  const groups = Array.from(days).filter(([day]) => day.startsWith(monthKey));
  const monthly = groups.flatMap(([, posts]) => posts);
  const todayKey = local(today, zone).slice(0, 10);
  const selectedTime = time || best || "09:00";
  const checkMonth = base.length === 500 && date && !date.startsWith(monthKey);
  const collision =
    current && date && !checkMonth && schedule.ready
      ? overlap(scheduled, current.id, date + "T" + selectedTime, zone)
      : undefined;
  function selectSlot(value: string) {
    setDate(value.slice(0, 10));
    setTime(value.slice(11, 16));
    say("");
    view(Temporal.PlainDate.from(value.slice(0, 10)).with({ day: 1 }));
  }
  function changeZone(next: string) {
    say("");
    setZone(next);
    if (!current?.scheduledFor) return;
    const saved = local(current.scheduledFor, zone);
    // Convert a saved time without overwriting an in-progress reschedule.
    if (date + "T" + time !== saved) return;
    const nextSlot = local(current.scheduledFor, next);
    setDate(nextSlot.slice(0, 10));
    setTime(nextSlot.slice(11, 16));
    view(Temporal.PlainDate.from(nextSlot.slice(0, 10)).with({ day: 1 }));
  }
  const start = month.subtract({ days: month.dayOfWeek - 1 });
  async function plan(d: string, item = current) {
    if (!item || busy || !schedule.ready) return;
    pick(item.id);
    wait(true);
    say("");
    try {
      const hour = time || peak(rows, zone, item.platform) || "09:00";
      const result = await move(
        item.id,
        item.version,
        item.scheduledFor,
        d ? d + "T" + hour : "",
        zone,
        d && d === date && item.id === selected
          ? (collision?.conflicts.map((a) => a.id) ?? [])
          : [],
      );
      say(
        result ||
          (d
            ? "Planned for " + d + " at " + hour + " · " + zone
            : "Returned to unscheduled"),
      );
      if (!result) {
        pin(undefined);
        search("");
        setDate(d);
        setTime(d ? hour : "");
        if (d) view(Temporal.PlainDate.from(d).with({ day: 1 }));
      }
    } catch (failure) {
      say(
        withReference(
          "Could not confirm this change. Check the calendar before trying again.",
          reportFailure("planner.save", failure),
        ),
      );
    } finally {
      wait(false);
    }
  }
  const card = (a: Item) => (
    <button
      type="button"
      className={"slot " + (a.id === current?.id ? "selected" : "")}
      aria-pressed={a.id === selected}
      disabled={busy}
      draggable
      key={a.id}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", a.id);
        if (a.id !== selected) choose(a.id);
      }}
      onClick={() => {
        choose(a.id);
        if (narrow || agenda) focusPlan();
      }}
    >
      <span className="hint">
        {a.scheduledFor ? local(a.scheduledFor, zone).slice(11) : a.kind} ·{" "}
        {a.intent}
      </span>
      {a.title}
    </button>
  );
  const drop = (e: React.DragEvent, d: string) => {
    e.preventDefault();
    const a = items.find((a) => a.id === e.dataTransfer.getData("text/plain"));
    if (!a || busy || !schedule.ready) return;
    const hour = time || peak(rows, zone, a.platform) || "09:00";
    if (d && overlap(scheduled, a.id, d + "T" + hour, zone)) {
      pin(a);
      pick(a.id);
      selectSlot(d + "T" + hour);
      focusPlan();
      return;
    }
    plan(d, a);
  };
  return (
    <>
      <div className="row my-6">
        <h2>
          {month.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </h2>
        <div className={styles.views} role="group" aria-label="Planner view">
          {(["Month", "Agenda"] as const).map((label) => (
            <button
              type="button"
              key={label}
              aria-pressed={agenda === (label === "Agenda")}
              onClick={() => setMode(label)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="actions-inline">
          <button
            className="secondary small"
            aria-label="Previous month"
            onClick={() => view(month.subtract({ months: 1 }))}
          >
            ‹
          </button>
          <button
            className="secondary small"
            onClick={() =>
              view(
                Temporal.PlainDate.from(
                  local(new Date(), zone).slice(0, 10),
                ).with({ day: 1 }),
              )
            }
          >
            Today
          </button>
          <button
            className="secondary small"
            aria-label="Next month"
            onClick={() => view(month.add({ months: 1 }))}
          >
            ›
          </button>
          <Link className="button small" href="/carousels">
            + New piece
          </Link>
        </div>
      </div>
      {schedule.ready && (
        <details
          className="panel mb-4"
          onToggle={(e) => check(e.currentTarget.open)}
        >
          <summary>
            Check monthly targets, repeated openings and Instagram grid
          </summary>
          {inspect && (
            <MonthCheck
              reschedule={(id) => {
                if (!busy) {
                  choose(id);
                  focusPlan();
                }
              }}
              month={monthKey}
              today={todayKey}
              select={(d) => {
                if (busy) return;
                setDate(d);
                say("");
                document
                  .getElementById("plan-post")
                  ?.scrollIntoView({ block: "center" });
              }}
              groups={groups}
              length={month.daysInMonth}
            />
          )}
        </details>
      )}
      {schedule.ready && monthly.length > 0 && (
        <div className="row mb-5">
          <span className="hint">
            {monthly.length} {monthly.length === 1 ? "post" : "posts"} shown ·{" "}
            {zone}. Calendar reminders include titles and private links. Import
            again after changes.
          </span>
          <button
            type="button"
            className="secondary small"
            disabled={busy}
            onClick={() =>
              download(
                new Blob([plannerExport(monthly, window.location.origin)], {
                  type: "text/calendar;charset=utf-8",
                }),
                "studio-" + monthKey + ".ics",
              )
            }
          >
            Export month (.ics)
          </button>
        </div>
      )}
      {!schedule.ready &&
        (schedule.error ? (
          <div role="alert" className={styles.warning}>
            {schedule.error}
            <button
              type="button"
              className="secondary small"
              onClick={schedule.retry}
            >
              Retry schedule
            </button>
          </div>
        ) : (
          <p role="status">Loading planned posts…</p>
        ))}
      {base.length === 500 && (
        <p className="hint">
          The draft picker includes recent posts and the displayed schedule.
          Find older drafts in the{" "}
          <Link className="blue" href="/content?plan=undated">
            Content library
          </Link>
          .
        </p>
      )}
      {current && (
        <form
          id="plan-post"
          className="panel fields"
          onSubmit={(e) => {
            e.preventDefault();
            if (checkMonth) {
              selectSlot(date + "T" + selectedTime);
              return;
            }
            plan(date);
          }}
        >
          <div className="choices">
            <label>
              Draft
              <select
                disabled={busy}
                value={current.id}
                onChange={(e) => choose(e.target.value)}
              >
                {items.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Date
              <input
                type="date"
                disabled={busy}
                min={todayKey}
                required
                value={date}
                onChange={(e) => {
                  say("");
                  const value = e.target.value;
                  setDate(value);
                  if (/^[1-9]\d{3}-/.test(value))
                    view(Temporal.PlainDate.from(value).with({ day: 1 }));
                }}
              />
            </label>
            <label>
              Time
              <input
                type="time"
                disabled={busy}
                required
                value={selectedTime}
                onChange={(e) => {
                  say("");
                  setTime(e.target.value);
                }}
              />
            </label>
            <label>
              Time zone
              <select
                disabled={busy}
                value={zone}
                onChange={(e) => changeZone(e.target.value)}
              >
                <option>UTC</option>
                {supportedZones.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          {collision && (
            <div className={styles.warning} role="status">
              <strong>Another post is planned within 15 minutes</strong>
              <span>
                {collision.conflicts
                  .slice(0, 3)
                  .map(
                    (a) =>
                      local(a.scheduledFor!, zone).replace("T", " ") +
                      " · " +
                      a.title,
                  )
                  .join(" / ")}
                {collision.conflicts.length > 3
                  ? " and " + (collision.conflicts.length - 3) + " more"
                  : ""}
              </span>
              {collision.suggestion && (
                <button
                  type="button"
                  disabled={busy}
                  className="secondary small"
                  onClick={() => selectSlot(collision.suggestion!)}
                >
                  Try {collision.suggestion.replace("T", " at ")}
                </button>
              )}
            </div>
          )}
          <div className="actions-inline">
            <button disabled={busy || !schedule.ready}>
              {checkMonth
                ? "Check selected month"
                : collision
                  ? "Plan anyway"
                  : "Plan post"}
            </button>
            {current.scheduledFor && (
              <button
                type="button"
                className="secondary"
                disabled={busy || !schedule.ready}
                onClick={() => plan("")}
              >
                Unschedule
              </button>
            )}
            <Link
              className="blue"
              href={paths[current.kind] + "/" + current.id}
            >
              Edit draft →
            </Link>
            <Link className="blue" href={"/content/" + current.id}>
              {current.review === "approved"
                ? "Approved"
                : current.review === "changes"
                  ? "Changes requested"
                  : current.review === "review"
                    ? "In review"
                    : "Draft"}{" "}
              · Review →
            </Link>
            {best
              ? "Best repeated hour on " +
                current.platform +
                " by average engagement · " +
                best
              : "Timing estimates need eight posts on " +
                current.platform +
                " with at least two in the same hour."}
          </div>
          <span role="status">{notice}</span>
        </form>
      )}
      {schedule.ready && agenda && (
        <section aria-label="Monthly agenda" className={styles.agenda}>
          {!groups.length && (
            <StudioEmpty
              compact
              icon="planner"
              title="No posts planned this month"
              actions={
                current ? (
                  <button
                    type="button"
                    className="secondary small"
                    onClick={focusPlan}
                  >
                    Choose a date
                  </button>
                ) : (
                  <Link href="/ideas" className="blue">
                    Explore ideas →
                  </Link>
                )
              }
            >
              Choose a draft and set a time to see it here.
            </StudioEmpty>
          )}
          {groups.map(([day, posts]) => (
            <section key={day} className={styles.group}>
              <h3>
                {Temporal.PlainDate.from(day).toLocaleString("en-US", {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                })}
                {day === todayKey && <span>Today</span>}
              </h3>
              {posts.map((a) => (
                <article key={a.id} className={styles.post}>
                  <time dateTime={a.scheduledFor!.toISOString()}>
                    {local(a.scheduledFor!, zone).slice(11, 16)}
                  </time>
                  <div>
                    <strong>{a.title}</strong>
                    <span className="hint">
                      {a.platform} · {a.kind} · {a.intent} ·{" "}
                      {reviewLabels[a.review] ?? "Draft"}
                    </span>
                  </div>
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      className="secondary small"
                      onClick={() => {
                        choose(a.id);
                        focusPlan();
                      }}
                    >
                      Reschedule
                    </button>
                    <Link className="blue" href={"/content/" + a.id}>
                      Review →
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          ))}
        </section>
      )}
      {(!agenda || unscheduled.length > 0) && (
        <section
          className="inset"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => drop(e, "")}
        >
          <div className="row">
            <div className="eyebrow">Unscheduled · {unscheduled.length}</div>
            {(unscheduled.length > 0 || filter) && (
              <input
                type="search"
                className={styles.search}
                aria-label="Search unscheduled drafts"
                placeholder="Search title, platform or goal"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            )}
          </div>
          {!matches.length && unscheduled.length > 0 && (
            <div className="row">
              <span role="status">No matching drafts.</span>
              <button className="secondary small" onClick={() => search("")}>
                Clear search
              </button>
            </div>
          )}
          <div className="flex gap-2 overflow-x-auto py-3">
            {matches.map(card)}
            {!items.some((a) => !a.scheduledFor) && (
              <StudioEmpty
                compact
                icon="planner"
                title="No drafts waiting"
                actions={
                  <>
                    <Link className="blue" href="/carousels">
                      Create a carousel →
                    </Link>
                    <Link className="blue" href="/reels">
                      Make a reel →
                    </Link>
                  </>
                }
              >
                Save a post to choose its date and time here.
              </StudioEmpty>
            )}
          </div>
        </section>
      )}
      {schedule.ready && !agenda && (
        <div className="overflow-x-auto">
          <div className="month-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((v) => (
              <div key={v} className="eyebrow text-center p-3">
                {v}
              </div>
            ))}
            {Array.from(
              {
                length:
                  Math.ceil((month.dayOfWeek - 1 + month.daysInMonth) / 7) * 7,
              },
              (_, i) => {
                const day = start.add({ days: i }),
                  iso = day.toString();
                return (
                  <div
                    key={iso}
                    className={
                      day.month === month.month ? "day" : "day outside"
                    }
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => drop(e, iso)}
                  >
                    <button
                      aria-label={"Choose " + iso}
                      onClick={() => {
                        setDate(iso);
                        say("");
                        if (window.innerWidth < 768)
                          document
                            .getElementById("plan-post")
                            ?.scrollIntoView({ block: "center" });
                      }}
                      className={
                        date === iso ||
                        (!date && iso === local(today, zone).slice(0, 10))
                          ? "small"
                          : "bare small"
                      }
                    >
                      {day.day}
                    </button>
                    {days.get(iso)?.map(card)}
                  </div>
                );
              },
            )}
          </div>
        </div>
      )}
    </>
  );
}
