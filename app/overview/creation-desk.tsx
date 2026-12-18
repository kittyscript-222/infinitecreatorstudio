"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import {
  Mic,
  Film,
  Radar,
  CalendarDays,
  Repeat2,
  ShoppingBag,
} from "lucide-react";
import { CreateButton } from "../launch";
import VoiceNote from "../(studio)/voice-note";
import { passages } from "@/lib/voice-campaign";
import css from "./desk.module.css";
const Pack = dynamic(() => import("../(studio)/campaign-pack"));
export default function CreationDesk({
  scope,
  manager,
  ai,
}: {
  scope: string;
  manager: boolean;
  ai: boolean;
}) {
  const [value, write] = useState("");
  const clips = useMemo(() => passages(value), [value]);
  const [opened, show] = useState(false);
  const [started, mount] = useState(false);
  return (
    <div className={css.wrap}>
      <h2>What do you want to create today?</h2>
      <div className={css.paths}>
        <button
          className="secondary"
          aria-expanded={opened}
          onClick={() => {
            mount(true);
            show(!opened);
          }}
        >
          <Mic />
          Speak an idea
        </button>
        <Link href="/reels#quick-cut">
          <Film />
          Upload footage
        </Link>
        <Link href="/trends">
          <Radar />
          Find ideas
        </Link>
        <Link href="/content">
          <Repeat2 />
          Repurpose a post
        </Link>
        <Link href="/week">
          <CalendarDays />
          Create my week
        </Link>
        <CreateButton seed={{ title: "", intent: "Sell" }}>
          <ShoppingBag />
          Promote an offer
        </CreateButton>
      </div>
      <div hidden={!opened}>
        <section className="panel fields mt-4">
          <h3>One idea, a full campaign</h3>
          <p>
            What happened? What surprised you? What should someone try? Record
            your thoughts or paste a transcript. Eight or more distinct
            sentences give you room for two carousels.
          </p>
          <VoiceNote brief campaign value={value} apply={write} />
          <label>
            Notes for this campaign
            <textarea
              rows={5}
              value={value}
              maxLength={12000}
              onChange={(e) => write(e.target.value)}
              placeholder="Start with one moment you can describe in detail…"
            />
          </label>
          <small>
            {value.length.toLocaleString("en-US")} / 12,000 characters ·{" "}
            {clips.length} passages. Review and remove private details before
            adapting a draft.
          </small>
          <div className="actions-inline">
            {value.trim().length >= 2 && value.trim().length <= 1800 && (
              <CreateButton seed={{ title: value.trim(), format: "Carousel" }}>
                Start a carousel
              </CreateButton>
            )}
            {manager && (
              <Link className="blue" href="/director#brain">
                Open story vault →
              </Link>
            )}
          </div>
          {clips.length > 200 && (
            <p role="alert">
              Split your notes into campaigns of up to 200 passages.
            </p>
          )}
          {started && <Pack scope={scope} clips={clips} voice ai={ai} />}
        </section>
      </div>
    </div>
  );
}
