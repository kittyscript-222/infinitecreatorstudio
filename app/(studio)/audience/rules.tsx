"use client";
import type { Rules } from "@/lib/commerce/plans-email";
type Segment = { id: string; name: string; settings: Rules; eligible: number };
export default function Filters({
  value,
  change,
  tags,
  segments,
}: {
  value: Rules;
  change: (next: Rules) => void;
  tags: string[];
  segments: Segment[];
}) {
  const match = segments.find(
    (s) =>
      s.settings.segment === value.segment &&
      s.settings.tag === value.tag &&
      s.settings.exclude === value.exclude,
  );
  return (
    <>
      {segments.length > 0 && (
        <label>
          Saved segment
          <select
            value={match?.id ?? ""}
            onChange={(e) =>
              change(
                segments.find((s) => s.id === e.target.value)?.settings ?? {
                  segment: "Everyone",
                  tag: "",
                  exclude: "",
                },
              )
            }
          >
            <option value="">Custom audience</option>
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.eligible} eligible
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Audience
        <select
          value={value.segment}
          onChange={(e) =>
            change({ ...value, segment: e.target.value as Rules["segment"] })
          }
        >
          {["Everyone", "Customers", "Prospects"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <div className="pair">
        {(["tag", "exclude"] as const).map((k) => (
          <label key={k}>
            {k === "tag" ? "With tag" : "Exclude tag"}
            <input
              list="mail-tags"
              maxLength={40}
              placeholder={k === "tag" ? "All tags" : "None"}
              value={value[k]}
              onChange={(e) => change({ ...value, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <datalist id="mail-tags">
        {tags.map((t) => (
          <option key={t}>{t}</option>
        ))}
      </datalist>
    </>
  );
}
