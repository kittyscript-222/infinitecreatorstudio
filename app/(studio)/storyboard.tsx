"use client";
import { useEffect, useRef, useState } from "react";
import {
  hookFace,
  makeSections,
  locate,
  movements,
  motifs,
  paintSection,
  type Section,
  type Art,
} from "@/lib/reel-art";
import { prepareHook } from "@/lib/hook-templates";
import { prepareTypeface } from "@/lib/typefaces";
import type { ArtProps } from "./art-controls";
import css from "./storyboard.module.css";

function Photo({ file }: { file: File }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    let active = true;
    c.clearRect(0, 0, 92, 84);
    void createImageBitmap(file, { resizeWidth: 128 })
      .then((image) => {
        if (active) {
          const scale = Math.max(92 / image.width, 84 / image.height);
          const w = image.width * scale,
            h = image.height * scale;
          c.drawImage(image, (92 - w) / 2, (84 - h) / 2, w, h);
        }
        image.close();
      })
      .catch(() => {
        if (active) c.fillText("Photo", 10, 44);
      });
    return () => {
      active = false;
    };
  }, [file]);
  return <canvas ref={ref} width={92} height={84} aria-label={file.name} />;
}
function BoardPreview({
  art,
  value,
  time,
  total,
  playing,
}: {
  art: Art;
  value: string;
  time: number;
  total: number;
  playing: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const current = locate(art.sections, time, total);
  const part = current.find((p) => p.end > time) ?? current[current.length - 1];
  const file = part.section.photos[part.slot];
  const [picture, setPicture] = useState<{ file: File; image: ImageBitmap }>();
  const openingFont = hookFace(art, value);
  const [loaded, loadedFont] = useState("");
  useEffect(() => {
    let active = true;
    void Promise.all([
      prepareTypeface(value),
      prepareTypeface(openingFont),
      prepareHook(art.animation),
    ])
      .then(() => {
        if (active) loadedFont(value + art.animation + openingFont);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value, art.animation, openingFont]);
  useEffect(() => {
    if (!file) return;
    let gone = false;
    let image: ImageBitmap | undefined;
    void createImageBitmap(file)
      .then((b) => {
        if (gone) b.close();
        else {
          image = b;
          setPicture({ file, image: b });
        }
      })
      .catch(() => {});
    return () => {
      gone = true;
      image?.close();
    };
  }, [file]);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 540, 960);
    paintSection(
      ctx,
      540,
      960,
      value,
      art,
      playing
        ? part
        : {
            ...part,
            elapsed: 1,
            p: Math.max(
              part.p,
              Math.min(0.35, 0.5 / Math.max(1, part.section.photos.length)),
            ),
          },
      picture && picture.file === file && picture.image.width
        ? picture.image
        : undefined,
    );
  }, [playing, part, picture, file, art, value, loaded]);
  return (
    <canvas
      ref={ref}
      className={css.screen}
      width={540}
      height={960}
      aria-label="Storyboard preview"
    />
  );
}

function move<T>(a: T[], i: number, j: number) {
  const next = [...a];
  next.splice(j, 0, ...next.splice(i, 1));
  return next;
}
export default function Storyboard({
  art,
  changeArt,
  value,
  disabled,
  seconds,
  brief,
  transcript,
}: ArtProps & { seconds: number; brief: string; transcript: () => string }) {
  const [script, write] = useState("");
  const [error, fail] = useState("");
  const [pending, busy] = useState(false);
  const [fraction, setFraction] = useState(0),
    [playing, play] = useState(false);
  const { sections } = art,
    total = Math.max(0.25, seconds);
  const time = fraction * total;
  function seek(seconds: number) {
    setFraction(Math.min(1, seconds / total));
  }
  const parts = locate(sections, Math.min(time, total), total);
  const active = parts.find((p) => p.end > time) ?? parts.at(-1);
  const i = active?.index ?? 0,
    section = sections[i];
  const position = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let frame = 0,
      last = performance.now();
    const tick = (now: number) => {
      position.current = Math.min(
        total,
        position.current + (now - last) / 1000,
      );
      last = now;
      setFraction(position.current / total);
      if (position.current >= total) play(false);
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total]);
  function jump(t: number) {
    play(false);
    seek(t);
  }
  function save(next: Section[], index: number) {
    changeArt({ ...art, sections: next });
    jump(locate(next, 0, total)[index]?.begin ?? 0);
    fail("");
  }
  function patch(changes: Partial<Section>) {
    changeArt({
      ...art,
      sections: sections.map((s, j) => (i === j ? { ...s, ...changes } : s)),
    });
  }
  function generate() {
    try {
      const body = script.trim() || transcript().trim() || brief;
      const source =
        art.hook.trim() && body && !body.startsWith(art.hook.trim())
          ? art.hook.trim() + "\n" + body
          : body;
      if (
        sections.length &&
        !window.confirm(
          "Regenerate section text? Existing photos and motion choices will stay in their sections.",
        )
      )
        return;
      const next = makeSections(source, total, sections);
      save(next, 0);
    } catch {
      fail("Use up to 20 short lines, each under 91 characters.");
    }
  }
  async function add(files: File[]) {
    if (!files.length) return;
    if (section.photos.length + files.length > 5) {
      fail(
        "Each section holds five images. Choose up to " +
          (5 - section.photos.length) +
          " more.",
      );
      return;
    }
    busy(true);
    play(false);
    try {
      for (const file of files) {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 16000000
        )
          throw Error();
        const im = await createImageBitmap(file);
        const pixels = im.width * im.height;
        im.close();
        if (pixels > 32000000) throw Error();
      }
      patch({ photos: [...section.photos, ...files] });
      fail("");
      jump(active!.begin);
    } catch {
      fail(
        "Use readable JPG, PNG or WebP photos under 16 MB and 32 megapixels each.",
      );
    } finally {
      busy(false);
    }
  }
  return (
    <fieldset className={css.board} disabled={disabled || pending}>
      <legend>Storyboard</legend>
      <label>
        Script or outline
        <textarea
          rows={3}
          maxLength={1800}
          value={script}
          onChange={(e) => write(e.target.value)}
          placeholder="One line per section, or use the current transcript or editing brief."
        />
      </label>
      <div className={css.row}>
        <button type="button" onClick={generate}>
          {sections.length ? "Regenerate storyboard" : "Generate storyboard"}
        </button>
        <small>Starts with five sections. Timing scales to your cut.</small>
      </div>
      {error && <p role="alert">{error}</p>}
      {section && active && (
        <>
          <div className={css.strip}>
            {parts.map(({ index, begin, section: s }) => (
              <button
                key={index}
                type="button"
                aria-pressed={i === index}
                onClick={() => jump(begin)}
              >
                <b>
                  {String(index + 1).padStart(2, "0")} · {begin.toFixed(1)}s
                </b>
                <span>
                  {(index === 0 && art.hook.trim()) ||
                    s.text ||
                    ["Hook", "Setup", "Story", "Reveal", "Close"][index] ||
                    "Section"}
                </span>
                <small>
                  {s.photos.length}/5 · {s.graphic}
                </small>
              </button>
            ))}
          </div>
          <div className={css.work}>
            <div className={css.player}>
              <BoardPreview
                playing={playing}
                art={art}
                value={value}
                time={time}
                total={total}
              />
              <input
                type="range"
                min={0}
                max={total}
                step={0.01}
                aria-label="Storyboard playhead"
                value={Math.min(time, total)}
                onChange={(e) => jump(+e.target.value)}
              />
              <button
                className="secondary"
                type="button"
                onClick={() => {
                  position.current = time >= total ? 0 : time;
                  play(!playing);
                }}
              >
                {playing ? "Pause" : "Play storyboard"}
              </button>
              <small>
                {Math.min(total, time).toFixed(1)} / {total.toFixed(1)}s
              </small>
            </div>
            <div className={css.fields}>
              <strong>
                Section {i + 1} · {active.begin.toFixed(1)}–
                {active.end.toFixed(1)}s
              </strong>
              <fieldset disabled={playing} className={css.fields}>
                <label>
                  {!i && art.hook.trim() ? "Opening hook" : "On-screen text"}
                  <textarea
                    rows={2}
                    maxLength={90}
                    value={!i && art.hook.trim() ? art.hook : section.text}
                    onChange={(e) => {
                      if (!i && art.hook.trim())
                        changeArt({ ...art, hook: e.target.value });
                      else patch({ text: e.target.value });
                    }}
                  />
                </label>
                <div className={css.pair}>
                  <label>
                    Text placement
                    <select
                      value={section.position}
                      onChange={(e) =>
                        patch({
                          position: e.target.value as Section["position"],
                        })
                      }
                    >
                      {["Top", "Center", "Bottom"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Timing weight
                    <select
                      value={section.duration}
                      onChange={(e) =>
                        save(
                          sections.map((s, j) =>
                            i === j ? { ...s, duration: +e.target.value } : s,
                          ),
                          i,
                        )
                      }
                    >
                      {[
                        ...new Set([
                          0.5,
                          1,
                          1.5,
                          2,
                          3,
                          4,
                          5,
                          6,
                          8,
                          10,
                          15,
                          20,
                          section.duration,
                        ]),
                      ]
                        .sort((a, b) => a - b)
                        .map((n) => (
                          <option key={n} value={n}>
                            {n}×
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Image motion
                    <select
                      value={section.motion}
                      onChange={(e) =>
                        patch({ motion: e.target.value as Section["motion"] })
                      }
                    >
                      {movements.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Motion graphic
                    <select
                      value={section.graphic}
                      onChange={(e) => {
                        patch({
                          graphic: e.target.value as Section["graphic"],
                        });
                        jump(active.begin + 0.48 * (active.end - active.begin));
                      }}
                    >
                      {motifs.map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label>
                  Section images · {section.photos.length}/5
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={section.photos.length === 5}
                    onChange={(e) => {
                      void add(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </label>
                <small>
                  Photos play in order. Empty sections show the original video.
                  Graphics and text appear over both.
                </small>
                {section.photos.map((file, j) => (
                  <div className={css.photo} key={j}>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={"Show image " + (j + 1)}
                      onClick={() =>
                        jump(
                          active.begin +
                            ((j + 0.5) * (active.end - active.begin)) /
                              section.photos.length,
                        )
                      }
                    >
                      <Photo file={file} />
                    </button>
                    <span>{file.name}</span>
                    <button
                      className="secondary"
                      type="button"
                      disabled={!j}
                      aria-label={"Move image " + (j + 1) + " earlier"}
                      onClick={() =>
                        patch({ photos: move(section.photos, j, j - 1) })
                      }
                    >
                      ↑
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      disabled={j === section.photos.length - 1}
                      aria-label={"Move image " + (j + 1) + " later"}
                      onClick={() =>
                        patch({ photos: move(section.photos, j, j + 1) })
                      }
                    >
                      ↓
                    </button>
                    <button
                      className="secondary"
                      type="button"
                      aria-label={"Remove image " + (j + 1)}
                      onClick={() =>
                        patch({
                          photos: section.photos.filter((_, n) => n !== j),
                        })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <div className={css.row}>
                  <button
                    className="secondary"
                    type="button"
                    disabled={!i}
                    onClick={() => save(move(sections, i, i - 1), i - 1)}
                  >
                    Move earlier
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    disabled={i === sections.length - 1}
                    onClick={() => save(move(sections, i, i + 1), i + 1)}
                  >
                    Move later
                  </button>
                  <button
                    type="button"
                    disabled={sections.length >= 20}
                    onClick={() =>
                      save(
                        [
                          ...sections.slice(0, i + 1),
                          { ...section, text: "", photos: [] },
                          ...sections.slice(i + 1),
                        ],
                        i + 1,
                      )
                    }
                  >
                    Add section
                  </button>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      if (window.confirm("Remove this section and its photos?"))
                        save(
                          sections.filter((_, j) => j !== i),
                          Math.max(0, i - 1),
                        );
                    }}
                  >
                    Remove section
                  </button>
                </div>
              </fieldset>
            </div>
          </div>
          <small>
            Add footage to render. Preview edits combines the board with the
            video and timed captions. Project backup includes your storyboard
            and photos.
          </small>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              if (
                window.confirm(
                  "Clear the storyboard and its photos? Your video and captions will stay.",
                )
              )
                save([], 0);
            }}
          >
            Clear storyboard
          </button>
        </>
      )}
    </fieldset>
  );
}
