"use client";
import { useState } from "react";
import Link from "next/link";
import { cell } from "@/lib/performance-report";
import { download } from "@/lib/render";
import { reportFailure } from "@/lib/failures";

const headings = [
  "Title",
  "Platform",
  "Format",
  "Goal",
  "Review",
  "Scheduled (UTC)",
  "Version",
];
export default function Sheet({
  rows,
}: {
  rows: { id: string; fields: (string | number)[] }[];
}) {
  const [selected, set] = useState<string[]>([]);
  const [sort, order] = useState({ position: -1, dir: 1 });
  const [error, say] = useState("");
  const sorted = rows.slice();
  const { position, dir } = sort;
  if (position >= 0)
    sorted.sort(
      (a, b) =>
        dir *
        String(a.fields[position]).localeCompare(
          String(b.fields[position]),
          "en",
          { numeric: true },
        ),
    );
  const picked = sorted.filter((r) => selected.includes(r.id));
  function save() {
    try {
      const data = [headings, ...picked.map((r) => r.fields)]
        .map((row) => row.map(cell).join(","))
        .join("\r\n");
      download(
        new Blob(["\uFEFF", data], { type: "text/csv;charset=utf-8" }),
        "studio-content.csv",
      );
      say("");
    } catch (e) {
      reportFailure("content.sheet", e);
      say("Couldn’t export this selection. Check your download settings.");
    }
  }
  return (
    <div className="panel fields" style={{ minWidth: 0 }}>
      <div className="row">
        <small>Sort and select posts on this page.</small>
        <button className="small" disabled={!picked.length} onClick={save}>
          Export selected CSV ({picked.length})
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div
        role="region"
        tabIndex={0}
        aria-label="Content table"
        style={{ overflowX: "auto" }}
      >
        <table style={{ textAlign: "left", width: "100%" }}>
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Select current page"
                  checked={picked.length === rows.length}
                  onChange={(e) =>
                    set(e.target.checked ? rows.map((r) => r.id) : [])
                  }
                />
              </th>
              {headings.map((name, i) => (
                <th
                  key={name}
                  aria-sort={
                    position === i
                      ? dir === 1
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    className="secondary small"
                    style={{ whiteSpace: "nowrap" }}
                    onClick={() =>
                      order({ position: i, dir: position === i ? -dir : 1 })
                    }
                  >
                    {name}
                    {position === i ? (dir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ id, fields }) => (
              <tr key={id} style={{ borderTop: "1px solid #dce5f3" }}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={"Select " + fields[0]}
                    checked={selected.includes(id)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...selected, id]
                          : selected.filter((v) => v !== id),
                      )
                    }
                  />
                </td>
                {fields.map((v, i) => (
                  <td
                    key={i}
                    style={{
                      padding: 12,
                      minWidth: i ? 90 : 230,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {i ? (
                      v || "—"
                    ) : (
                      <Link className="blue" href={"/content/" + id}>
                        {v}
                      </Link>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
