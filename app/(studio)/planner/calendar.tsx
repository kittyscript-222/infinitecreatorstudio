"use client";
import { reportFailure, withReference } from "@/lib/failures";
import StudioEmpty from "@/app/studio-empty";
import { useState } from "react";
import { Temporal } from "@js-temporal/polyfill";
import { plannerExport } from "@/lib/planner-export";
import { download } from "@/lib/render";
import { peak, local } from "@/lib/calendar";
import { paths } from "@/lib/ai/model";
import type { planning } from "@/lib/db/planning";
import Link from "next/link";
type Db = ReturnType<typeof planning>;
type Item = Awaited<ReturnType<Db["backlog"]>>[number];
export default function Calendar({
  items,
  initial,
  chosen,
  rows,
  move,
  today,
}: {
  items: Item[];
  initial?: string;
  chosen?: string;
  rows: Awaited<ReturnType<Db["stats"]>>;
  move: (
    key: string,
    version: number,
    prior: Date | null,
    slot: string,
    zone: string,
  ) => Promise<string>;
  today: Date;
}) {
  const starting = initial
    ? items.find((a) => a.id === initial)
    : (items.find((a) => !a.scheduledFor) ?? items[0]);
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
        (chosen || slot || local(today, "UTC")).slice(0, 10),
      ).with({
        day: 1,
      }),
    ),
    [selected, pick] = useState(starting?.id),
    [time, setTime] = useState(slot.slice(11, 16)),
    [date, setDate] = useState(slot.slice(0, 10)),
    [notice, say] = useState(""),
    [busy, wait] = useState(false);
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
    pick(id);
    say("");
    setDate(value.slice(0, 10));
    setTime(value.slice(11, 16));
    if (value)
      view(Temporal.PlainDate.from(value.slice(0, 10)).with({ day: 1 }));
  }
  const best = current && peak(rows, zone, current.platform);
  const days = new Map<string, Item[]>();
  for (const a of items)
    if (a.scheduledFor) {
      const day = local(a.scheduledFor, zone).slice(0, 10);
      days.set(day, [...(days.get(day) || []), a]);
    }
  const monthKey = month.toString().slice(0, 7);
  for (const day of days.values())
    day.sort((a, b) => Number(a.scheduledFor) - Number(b.scheduledFor));
  const monthly = Array.from(days)
    .filter(([day]) => day.startsWith(monthKey))
    .flatMap(([, posts]) => posts);
  function changeZone(next: string) {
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
    if (!item || busy) return;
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
      );
      say(
        result ||
          (d
            ? "Planned for " + d + " at " + hour + " · " + zone
            : "Returned to unscheduled"),
      );
      if (!result) {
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
      onClick={() => choose(a.id)}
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
    if (a) plan(d, a);
  };
  return (
    <>
      <div className="row my-6">
        <h2>
          {month.toLocaleString("en-US", { month: "long", year: "numeric" })}
        </h2>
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
      {monthly.length > 0 && (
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
      {items.length === 500 && (
        <p className="hint">
          This calendar shows up to 500 posts. Open an older post from My
          content to include it.
        </p>
      )}
      {current && (
        <form
          id="plan-post"
          className="panel fields"
          onSubmit={(e) => {
            e.preventDefault();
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
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <label>
              Time
              <input
                type="time"
                required
                value={time || best || "09:00"}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>
            <label>
              Time zone
              <select value={zone} onChange={(e) => changeZone(e.target.value)}>
                <option>UTC</option>
                {supportedZones.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="actions-inline">
            <button disabled={busy}>Plan post</button>
            {current.scheduledFor && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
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
              : "No timing estimate yet. Log eight posts on " +
                current.platform +
                " with at least two in the same hour."}
          </div>
          <span role="status">{notice}</span>
        </form>
      )}
      <section
        className="inset"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => drop(e, "")}
      >
        <div className="eyebrow">Unscheduled · latest 500 drafts</div>
        <div className="flex gap-2 overflow-x-auto py-3">
          {items.filter((a) => !a.scheduledFor).map(card)}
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
                  className={day.month === month.month ? "day" : "day outside"}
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
    </>
  );
}
