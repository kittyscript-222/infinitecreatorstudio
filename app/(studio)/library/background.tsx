"use client";
import { reportFailure } from "@/lib/failures";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { drawCrop, flatten, height, width } from "@/lib/canvas-background";
import { useEditExit } from "../use-edit-exit";

export default function Background({
  workspace,
  savedIds,
  folder,
}: {
  workspace: string;
  savedIds: string[];
  folder?: string;
}) {
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [photo, choose] = useState<ImageBitmap>();
  const [zoom, setZoom] = useState(100);
  const [x, moveX] = useState(50),
    [y, moveY] = useState(50);
  const [recent, tell] = useState<{
      id: string;
      message: string;
      destination: string;
    }>(),
    [error, fail] = useState("");
  const status = recent && savedIds.includes(recent.id) ? recent.message : "";
  const [busy, wait] = useState(false);
  const job = useRef("");
  const picking = useRef(false);
  useEditExit(() => !!photo);
  const lastShown = useRef("");
  // A successful upload can outlive a dropped or stale router refresh.
  // Only retry navigation. Never resubmit a crop or interrupt a new edit.
  useEffect(() => {
    if (recent && status) lastShown.current = recent.id;
    if (!recent || lastShown.current === recent.id || photo || busy) return;
    const timer = window.setTimeout(() => {
      if (!picking.current && location.pathname === "/library")
        location.replace(recent.destination);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [recent, status, photo, busy]);
  useEffect(() => () => photo?.close(), [photo]);
  useEffect(() => {
    if (photo && canvas.current) drawCrop(canvas.current, photo, zoom, x, y);
  }, [photo, x, y, zoom]);

  async function open(file: File) {
    wait(true);
    fail("");
    tell(undefined);
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
        !file.size ||
        file.size > 10000000
      )
        throw Error();
      const image = await createImageBitmap(file);
      if (image.width * image.height > 50000000) {
        image.close();
        throw Error();
      }
      setZoom(100);
      moveX(50);
      moveY(50);
      job.current = crypto.randomUUID();
      choose(image);
    } catch (failure) {
      reportFailure("library.read", failure);
      fail("Choose a readable JPG, PNG or WebP up to 10 MB and 50 megapixels.");
    } finally {
      wait(false);
    }
  }
  async function save(form: HTMLFormElement) {
    if (busy || picking.current || !photo || !canvas.current) return;
    const data = new FormData(form);
    const label = String(data.get("label") ?? "").trim();
    const group = String(data.get("folder") ?? "").trim() || "Unsorted";
    if (!label) {
      fail("Add a name for the photo.");
      return;
    }
    picking.current = true;
    wait(true);
    fail("");
    try {
      drawCrop(canvas.current, photo, zoom, x, y);
      const response = await fetch("/api/images/canvas", {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(45000),
        headers: {
          "Content-Type": "application/octet-stream",
          "x-workspace": workspace,
          "x-request-id": job.current,
          "x-label": encodeURIComponent(label),
          "x-folder": encodeURIComponent(group),
        },
        body: flatten(canvas.current),
      });
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: "Use a short name and folder without control characters.",
          403: "The active workspace changed. Return to the original workspace before saving.",
          409: "Library full. Remove a photo before saving another.",
          413: "The connection rejected this crop. Try a different network.",
          422: "The crop was incomplete. Try again.",
          429: "Too many saves. Please wait ten minutes.",
        };
        fail(
          messages[response.status] ??
            "Could not confirm this save. Retry here or check your library.",
        );
        return;
      }
      const result = await response.json();
      if (!result?.id) throw Error("Unconfirmed save");
      choose(undefined);
      tell({
        id: result.id,
        destination: folder
          ? "/library?folder=" + encodeURIComponent(group)
          : "/library",
        message:
          "Saved " +
          label +
          " in " +
          group +
          ". Choose it under Background in your carousel.",
      });
      if (folder && group !== folder)
        router.replace("/library?folder=" + encodeURIComponent(group));
      else router.refresh();
    } catch (failure) {
      reportFailure("library.save", failure);
      fail(
        "Save interrupted. Retry this crop without changing it to avoid a second copy.",
      );
    } finally {
      wait(false);
      picking.current = false;
    }
  }
  return (
    <form
      className="panel fields"
      onSubmit={(event) => {
        event.preventDefault();
        void save(event.currentTarget);
      }}
    >
      <div className="eyebrow blue">Carousel background</div>
      <h2>Add a photo</h2>
      <p>
        Choose a photo to preview it on this device. Saving shares the visible
        crop, name and folder with your workspace. The original file stays on
        this device.
      </p>
      <fieldset className="fields min-w-0" disabled={busy}>
        <label>
          Choose a photo · JPG, PNG or WebP up to 10 MB
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void open(file);
            }}
          />
        </label>
        {photo && (
          <div className="columns">
            <div>
              <canvas
                aria-label="Background crop preview"
                className="w-full rounded-xl"
                width={width}
                height={height}
                ref={canvas}
              />
              <p className="hint">4:5 · 1080 × 1350</p>
            </div>
            <div className="fields">
              <label>
                Photo name
                <input
                  required
                  name="label"
                  maxLength={120}
                  placeholder="Window light"
                />
              </label>
              <label>
                Folder
                <input
                  name="folder"
                  maxLength={48}
                  defaultValue={folder || "Unsorted"}
                />
              </label>
              <label>
                Zoom · {zoom}%
                <input
                  type="range"
                  min="100"
                  max="300"
                  value={zoom}
                  onChange={(e) => setZoom(+e.target.value)}
                />
              </label>
              <label>
                Horizontal position
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={x}
                  onChange={(e) => moveX(+e.target.value)}
                />
              </label>
              <label>
                Vertical position
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={y}
                  onChange={(e) => moveY(+e.target.value)}
                />
              </label>
              <div className="actions-inline">
                <button>Save to workspace</button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    choose(undefined);
                    fail("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </fieldset>
      {(busy || status) && (
        <span role="status">{busy ? "Working…" : status}</span>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
