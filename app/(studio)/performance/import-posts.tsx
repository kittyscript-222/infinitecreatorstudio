"use client";
import { feedback } from "@/lib/user-error";
import { reportFailure } from "@/lib/failures";
import { useState, useTransition, useRef } from "react";
import { UploadCloud, Download } from "lucide-react";
import type { readPosts } from "@/lib/read-posts";
import { importResults } from "./actions";
import css from "./performance.module.css";

type Preview = ReturnType<typeof readPosts>;

export default function ImportPosts({
  workspace,
  account,
  handle,
}: {
  workspace: string;
  account: string;
  handle?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const [zone, setZone] = useState("UTC");
  const [error, say] = useState("");
  const [success, confirm] = useState("");
  const [busy, start] = useTransition();
  const rows = preview?.rows ?? [],
    invalid = preview?.errors.length ?? 0;
  function reset() {
    setPreview(undefined);
    say("");
    confirm("");
  }
  function load(file?: File) {
    reset();
    if (!file) return;
    if (file.size > 524288) {
      say("Choose a CSV of 512 KB or less.");
      return;
    }
    start(async () => {
      try {
        const { readPosts } = await import("@/lib/read-posts");
        const text = await file.text();
        setPreview(readPosts(text, zone.trim(), handle));
      } catch (e) {
        reportFailure("analytics.read", e);
        say(
          feedback(
            e,
            "The file could not be read. Choose a UTF-8 CSV and try again.",
          ),
        );
      }
    });
  }
  function save() {
    say("");
    start(async () => {
      try {
        const result = await importResults(workspace, account, rows);
        if (result.error) {
          say(result.error);
          return;
        }
        confirm(
          "Imported " +
            result.count +
            (result.count === 1 ? " post" : " posts") +
            ". Existing matches were refreshed. Search your full history in Analytics.",
        );
        setPreview(undefined);
        if (input.current) input.current.value = "";
      } catch (failure) {
        reportFailure("analytics.import", failure);
        say(
          "Import could not be confirmed. Reload and retry the same file to refresh matching posts.",
        );
      }
    });
  }
  return (
    <details id="import-results" className={"panel my-6 " + css.importer}>
      <summary>Import past posts from CSV</summary>
      <div className="row">
        <p className="hint">
          Bring in up to 200 posts for{" "}
          {handle ? "@" + handle : "this workspace"}. Check your file here
          before sending any results.
        </p>
        <a
          className="blue hint"
          href={
            "data:text/csv;charset=utf-8," +
            encodeURIComponent(
              "Title,Published,Format,Platform,Post ID,Reach,Likes,Comments,Saves,Shares\r\n",
            )
          }
          download="post-results.csv"
        >
          <Download size={15} className="inline" /> Download template
        </a>
      </div>
      <p className="hint">
        Include a title, published date, format, reach, likes, comments, saves
        and shares. Use YYYY-MM-DD or MM/DD/YYYY with optional 24-hour times.
        Times without an offset use the time zone below. Platform defaults to
        Instagram.
      </p>
      <fieldset className={css.files} disabled={busy}>
        <label>
          Time zone
          <input
            value={zone}
            maxLength={80}
            placeholder="America/New_York"
            onChange={(e) => {
              setZone(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          Results CSV
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => load(e.target.files?.[0])}
          />
        </label>
        {!preview && (
          <button
            className="secondary"
            onClick={() =>
              input.current?.files?.[0]
                ? load(input.current.files[0])
                : input.current?.click()
            }
          >
            Preview CSV
          </button>
        )}
      </fieldset>
      {busy && <p role="status">Processing results…</p>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <div>
          <h3>
            {rows.length} ready · {invalid} to fix
          </h3>
          {invalid > 0 && (
            <div role="alert">
              <p className="hint">
                Rows with errors will be skipped. Use whole numbers, positive
                reach and explicit zeros for measured counts.
              </p>
              {preview.errors.slice(0, 5).map((msg) => (
                <p key={msg} className="hint">
                  {msg}
                </p>
              ))}
              {invalid > 5 && (
                <span className="hint">And {invalid - 5} more</span>
              )}
            </div>
          )}
          {!!rows.length && (
            <>
              <div
                className={css.preview}
                role="region"
                tabIndex={0}
                aria-label="Posts ready to import"
              >
                <table>
                  <thead>
                    <tr>
                      {[
                        "Post",
                        "Published (UTC)",
                        "Reach",
                        "Likes",
                        "Comments",
                        "Saves",
                        "Shares",
                      ].map((label) => (
                        <th key={label}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, i) => (
                      <tr key={i}>
                        <td>
                          <strong>{row.title}</strong>
                          <br />
                          {row.platform} · {row.format}
                        </td>
                        <td data-label="Published (UTC)">
                          {row.published.slice(0, 16).replace("T", " ")}
                        </td>
                        {(
                          [
                            "reach",
                            "likes",
                            "comments",
                            "saves",
                            "shares",
                          ] as const
                        ).map((key) => (
                          <td key={key} data-label={key}>
                            {row[key].toLocaleString("en-US")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="hint">
                Reimporting a CSV updates matches by platform and post ID, or by
                platform, username, time and title when there’s no ID. Include
                Instagram post IDs to avoid counting synced posts twice.
              </p>
              <div className="actions">
                <button disabled={busy} onClick={save}>
                  <UploadCloud size={17} />
                  Import {rows.length} {rows.length === 1 ? "post" : "posts"}
                  {invalid ? " · skip " + invalid : ""}
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    reset();
                    if (input.current) input.current.value = "";
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {success && (
        <p role="status" className="blue">
          {success}
        </p>
      )}
    </details>
  );
}
