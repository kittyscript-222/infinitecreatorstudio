"use client";
import { useEffect, useRef, useState } from "react";
import { audition, effects, type Effect } from "@/lib/reel-effects";
import type { Settings } from "@/lib/edit";

export default function SoundEffects({
  settings,
  adjust,
}: {
  settings: Settings;
  adjust: (patch: Partial<Settings>) => void;
}) {
  const player = useRef<AudioContext | null>(null);
  const [error, fail] = useState(false);
  useEffect(
    () => () => {
      void player.current?.close();
      player.current = null;
    },
    [],
  );
  const effect = settings.accents
    ? (settings.effect ?? "Quiet transitions")
    : "Off";
  const level = settings.effectVolume ?? 40;
  async function listen(sound: Effect) {
    fail(false);
    try {
      void player.current?.close();
      const ctx = new AudioContext();
      player.current = ctx;
      await ctx.resume();
      if (player.current !== ctx) return;
      const samples = audition(sound, level, 48000);
      const buffer = ctx.createBuffer(1, samples.length, 48000);
      buffer.getChannelData(0).set(samples);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => {
        if (player.current === ctx) {
          player.current = null;
          void ctx.close();
        }
      };
      source.start();
    } catch {
      fail(true);
    }
  }
  return (
    <>
      <label>
        Sound effects
        <select
          value={effect}
          onChange={(e) => {
            const mode = e.target.value;
            adjust({
              accents: mode !== "Off",
              effect: effects.find((v) => v === mode),
            });
          }}
        >
          <option>Off</option>
          <option>Quiet transitions</option>
          {effects.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      {settings.accents && settings.effect && (
        <>
          <label>
            Effects volume · {level}%
            <input
              type="range"
              min="0"
              max="100"
              value={level}
              onChange={(e) => adjust({ effectVolume: +e.target.value })}
            />
          </label>
          <div className="actions-inline">
            <button
              type="button"
              className="secondary small"
              disabled={!level}
              onClick={() => void listen(settings.effect!)}
            >
              Play sample
            </button>
          </div>
          {error && (
            <small role="alert">
              Sample unavailable. Use Preview edits to check the mix.
            </small>
          )}
          <small>
            {effect === "Airy whoosh"
              ? "Whooshes follow cuts."
              : effect === "Soft mix"
                ? "Whooshes follow cuts. Pops and clicks mark new caption groups."
                : "Follows cuts and new caption groups."}{" "}
            Effects soften under timed speech. A continuous shot without
            captions has no automatic cues.
          </small>
        </>
      )}
      {effect === "Quiet transitions" && (
        <small>Soft air at occasional quiet scene changes.</small>
      )}
    </>
  );
}
