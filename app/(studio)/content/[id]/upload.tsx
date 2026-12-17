"use client";
import { reportFailure } from "@/lib/failures";
import { useEffect, useState } from "react";
export default function ReelUpload({
  accounts,
  limit,
  preferred,
  workspace,
  piece,
  version,
  due,
}: {
  limit: number;
  preferred?: string;
  accounts: { id: string; handle: string }[];
  workspace: string;
  piece: string;
  version: number;
  due: string;
}) {
  const [file, choose] = useState<File>(),
    [url, preview] = useState(""),
    [busy, wait] = useState(false),
    [error, say] = useState("");
  useEffect(() => {
    if (file) {
      const src = URL.createObjectURL(file);
      preview(src);
      return () => URL.revokeObjectURL(src);
    }
    preview("");
  }, [file]);
  if (!accounts.length)
    return <p>Reconnect an account with access through the planned time.</p>;
  return (
    <form
      className="fields"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file || file.size > limit || busy) return;
        const connection = String(
          new FormData(e.currentTarget).get("connection"),
        );
        wait(true);
        say("");
        try {
          const r = await fetch(
            "/api/publish/reel?" +
              new URLSearchParams({
                workspace,
                piece,
                version: String(version),
                due,
                connection,
              }),
            {
              method: "POST",
              body: file,
              headers: { "Content-Type": "video/mp4", "X-Confirm": "publish" },
            },
          );
          if (r.status !== 201) throw Error();
          location.assign("/content/" + piece);
        } catch (failure) {
          reportFailure("content.upload", failure);
          say(
            "Check your MP4, approval and calendar slot. Up to 20 reels can wait in the queue.",
          );
          wait(false);
        }
      }}
    >
      <label>
        Publish to
        <select
          name="connection"
          required
          defaultValue={accounts.find((a) => a.id === preferred)?.id ?? ""}
        >
          <option value="">Choose account</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              @{a.handle}
            </option>
          ))}
        </select>
      </label>
      <label>
        Finished MP4 · up to {limit / 1000000} MB
        <input
          type="file"
          required
          disabled={busy}
          accept="video/mp4"
          onChange={(e) => {
            const f = e.target.files?.[0];
            choose(f);
            say(f && f.size > limit ? "Choose a smaller file." : "");
          }}
        />
      </label>
      {url && <video src={url} controls playsInline className="max-h-96" />}
      <label className="check consent-label">
        <input key={url} required type="checkbox" /> I reviewed this video and
        approve uploading it with the saved caption for{" "}
        {new Date(due).toUTCString()}.
      </label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy || !file || file.size > limit}>
        {busy ? "Uploading…" : "Upload and queue reel"}
      </button>
    </form>
  );
}
