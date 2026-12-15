"use client";
import { useEffect, useRef, useState } from "react";
import { reportFailure } from "@/lib/failures";
import styles from "./rules.module.css";

export async function encodeNote(file: Blob) {
  if (!file.size || file.size > 12 * 1024 * 1024) throw Error();
  const context = new OfflineAudioContext(1, 1, 44100);
  const decoded = await context.decodeAudioData(await file.arrayBuffer());
  if (decoded.duration < 0.35 || decoded.duration > 60.5) throw Error();
  const samples = new Int16Array(Math.min(decoded.length, 44100 * 60));
  const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
    decoded.getChannelData(i),
  );
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    let sum = 0;
    for (const ch of channels) sum += ch[i];
    samples[i] = Math.round(
      32767 * Math.max(-1, Math.min(1, sum / channels.length)),
    );
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  if (peak < 32) throw Error();
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const encoder = new Mp3Encoder(1, 44100, 64);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < samples.length; i += 1152) {
    parts.push(
      new Uint8Array(encoder.encodeBuffer(samples.subarray(i, i + 1152))),
    );
    if (i % (1152 * 128) === 0)
      await new Promise((resolve) => setTimeout(resolve, 0));
  }
  parts.push(new Uint8Array(encoder.flush()));
  return new Blob(parts, { type: "audio/mpeg" });
}
export type NoteActions = {
  saveNote: (
    offer: string,
    keyword: string,
    previous: string | null,
    form: FormData,
  ) => Promise<string>;
  listen: (offer: string, id: string) => Promise<Uint8Array | undefined>;
};
export function Player({ audio }: { audio: Blob }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(audio);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [audio]);
  return (
    <audio
      controls
      ref={ref}
      aria-label="Voice note preview"
      className={styles.audio}
    />
  );
}
export default function Voice({
  offer,
  keyword,
  id,
  saveNote,
  listen,
  live,
}: {
  offer: string;
  keyword: string;
  id?: string;
  live: boolean;
} & NoteActions) {
  const [clip, setClip] = useState<Blob>(),
    [existing, setExisting] = useState<Blob>(),
    [busy, setBusy] = useState(""),
    [message, setMessage] = useState("");
  const panel = useRef<HTMLDetailsElement>(null);
  const recorder = useRef<MediaRecorder | null>(null),
    mounted = useRef(true);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const rec = recorder.current;
      if (rec) {
        rec.onstop = null;
        rec.stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);
  useEffect(() => {
    if (busy !== "Recording") return;
    const start = Date.now();
    const timer = setInterval(() => {
      const time = Math.floor((Date.now() - start) / 1000);
      setSeconds(time);
      if (time >= 59 && recorder.current?.state === "recording")
        recorder.current.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [busy]);
  async function prepare(file: Blob) {
    setBusy("Preparing audio");
    setMessage("");
    setClip(undefined);
    try {
      setClip(await encodeNote(file));
    } catch {
      setMessage(
        "Choose a playable audio file with sound, up to 60 seconds and 12 MB, or record again.",
      );
    } finally {
      setBusy("");
    }
  }
  async function record() {
    setMessage("");
    setBusy("Opening microphone");
    setSeconds(0);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || !panel.current?.open) {
        if (mounted.current) setBusy("");
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const rec = new MediaRecorder(stream);
      recorder.current = rec;
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
        recorder.current = null;
        void prepare(new Blob(parts, { type: rec.mimeType }));
      };
      rec.onerror = () => {
        rec.onstop = null;
        rec.stream.getTracks().forEach((t) => t.stop());
        setBusy("");
        setMessage("Recording stopped. Please try again or upload audio.");
      };
      rec.start();
      setBusy("Recording");
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setBusy("");
      setMessage(
        "Allow microphone access in this browser or upload an audio file.",
      );
    }
  }
  async function change(action: "listen" | "remove" | "save") {
    if (
      action === "remove" &&
      !confirm(
        "Remove this voice note? Matching DMs will use the usual text rules.",
      )
    )
      return;
    setBusy(action === "listen" ? "Loading audio" : "Saving");
    setMessage("");
    try {
      if (action === "listen" && id) {
        const data = await listen(offer, id);
        if (!data) throw Error();
        setExisting(new Blob([new Uint8Array(data)], { type: "audio/mpeg" }));
        return;
      }
      const form = new FormData();
      if (action === "save" && clip) form.set("audio", clip, "note.mp3");
      else if (action === "remove") form.set("remove", "yes");
      else return;
      const error = await saveNote(offer, keyword, id ?? null, form);
      setMessage(
        error ||
          (action === "save" ? "Voice note saved." : "Voice note removed."),
      );
      if (!error) {
        setClip(undefined);
        setExisting(undefined);
      }
    } catch (error) {
      reportFailure("automation.voice", error);
      setMessage(
        "Could not confirm this change. Refresh to check the saved note.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <details
      ref={panel}
      className={styles.voice}
      onToggle={(event) => {
        if (event.currentTarget.open) return;
        if (recorder.current?.state === "recording") recorder.current.stop();
        event.currentTarget
          .querySelectorAll("audio")
          .forEach((player) => player.pause());
      }}
    >
      <summary>
        Voice note · {id ? (live ? "Active" : "Saved") : "Add audio"}
      </summary>
      <div className={styles.stack}>
        <p className="hint">
          When someone DMs “{keyword}”, Autopilot sends this recording instead
          of generating a text reply. Applies across this workspace. Changing
          the keyword removes the recording.
        </p>
        {id && (
          <div className="actions-inline">
            {!existing && (
              <button
                className="secondary small"
                disabled={!!busy}
                onClick={() => change("listen")}
              >
                Listen to saved note
              </button>
            )}
            <button
              className="secondary small"
              disabled={!!busy}
              onClick={() => change("remove")}
            >
              Remove note
            </button>
          </div>
        )}
        {existing && <Player audio={existing} />}
        <div className="actions-inline">
          {busy === "Recording" ? (
            <button
              onClick={() => {
                if (recorder.current?.state === "recording")
                  recorder.current.stop();
              }}
            >
              Stop · {seconds}s
            </button>
          ) : (
            <button
              disabled={!!busy}
              className="secondary small"
              onClick={record}
            >
              Record voice note
            </button>
          )}
        </div>
        <label>
          Or upload audio · up to 60 seconds, 12 MB
          <input
            type="file"
            accept="audio/*"
            disabled={!!busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void prepare(f);
            }}
          />
        </label>
        {clip && (
          <>
            <strong>Preview new recording</strong>
            <Player audio={clip} />
            <p className="hint">
              {live
                ? "Saving activates this recording immediately for new matches."
                : "Save now and enable Autopilot in Inbox rules to send automatically."}
            </p>
            <div className="actions-inline">
              <button disabled={!!busy} onClick={() => change("save")}>
                {id ? "Replace voice note" : "Save voice note"}
              </button>
              <button
                className="secondary small"
                disabled={!!busy}
                onClick={() => setClip(undefined)}
              >
                Discard
              </button>
            </div>
          </>
        )}
        <span role="status">{busy || message}</span>
      </div>
    </details>
  );
}
