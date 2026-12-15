"use client";
import { reportFailure } from "@/lib/failures";
import { transcriptText } from "@/lib/week";
import { useEffect, useRef, useState } from "react";

export default function Capture({
  onText,
}: {
  onText: (text: string) => void;
}) {
  const [error, warn] = useState(""),
    [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [recording, setRecording] = useState(false);
  useEffect(() => {
    const open = () => {
      if (location.hash === "#capture") {
        const panel = document.querySelector<HTMLDetailsElement>("#capture");
        if (panel) {
          panel.open = true;
          panel.scrollIntoView();
        }
      }
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  const recorder = useRef<MediaRecorder | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const stop = () => {
      if (document.hidden && recorder.current?.state === "recording")
        recorder.current.stop();
    };
    document.addEventListener("visibilitychange", stop);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", stop);
      const r = recorder.current;
      if (r?.state === "recording") r.stop();
      r?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function record() {
    setBusy(true);
    warn("");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current || document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = new MediaRecorder(stream);
      recorder.current = r;
      const chunks: Blob[] = [];
      const timer = setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 120000);
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        clearTimeout(timer);
        r.stream.getTracks().forEach((t) => t.stop());
        if (!mounted.current) return;
        setRecording(false);
        if (chunks.length)
          setUrl(URL.createObjectURL(new Blob(chunks, { type: r.mimeType })));
        else warn("No audio captured.");
      };
      r.start();
      setRecording(true);
    } catch (failure) {
      reportFailure("plan.capture", failure);
      stream?.getTracks().forEach((t) => t.stop());
      warn("Microphone unavailable. Paste your notes instead.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      id="capture"
      onToggle={(e) => {
        if (!e.currentTarget.open && recorder.current?.state === "recording")
          recorder.current.stop();
      }}
    >
      <summary>Capture a voice note or open a transcript</summary>
      <div className="fields mt-4">
        <p className="hint">
          Local playback only. Recording stops after two minutes or when this
          tab is hidden. Save the audio before leaving. Type the key points
          above.
        </p>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => (recording ? recorder.current?.stop() : record())}
        >
          {recording ? "Stop recording" : "Record voice note"}
        </button>
        {url && (
          <>
            <audio controls src={url} className="w-full" />
            <a download="studio-note" href={url} className="blue">
              Download audio
            </a>
            <button className="secondary" onClick={() => setUrl("")}>
              Discard recording
            </button>
          </>
        )}
        <label>
          Replace notes from a text file
          <input
            type="file"
            accept=".txt,.srt,.vtt,text/plain,text/vtt"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              e.target.value = "";
              try {
                if (f.size > 200000) throw Error();
                const text = new TextDecoder("utf-8", { fatal: true }).decode(
                  await f.arrayBuffer(),
                );
                if (!text.trim() || text.includes("\0") || text.length > 50000)
                  throw Error();
                onText(transcriptText(f.name, text));
                warn("");
              } catch (failure) {
                reportFailure("plan.transcript", failure);
                warn(
                  "Choose a UTF-8 text, SRT or WebVTT file with up to 50,000 characters.",
                );
              }
            }}
          />
        </label>
        {error && <span role="alert">{error}</span>}
      </div>
    </details>
  );
}
