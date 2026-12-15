"use client";
import { reportFailure } from "@/lib/failures";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { hasSavedCut, projectKey } from "@/lib/device-cuts";
import { ArrowUpRight, Film, Upload, Laptop } from "lucide-react";
import { CreateButton } from "../launch";
import { queueFootage, footageError } from "../footage";
import css from "./start.module.css";

// Small line illustrations keep the shortcuts readable even on a narrow phone.
function Artwork({ kind }: { kind: "Carousel" | "Reel" | "Video" | "Story" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 172 88"
      width="172"
      height="88"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse
        cx="86"
        cy="78"
        rx="48"
        ry="4"
        fill="currentColor"
        opacity=".09"
      />
      {kind === "Carousel" ? (
        <>
          {[-1, 1].map((i) => (
            <g
              key={i}
              transform={
                "translate(" + i * 28 + " 6) rotate(" + i * 12 + " 86 46)"
              }
            >
              <rect
                x="64"
                y="12"
                width="44"
                height="54"
                rx="6"
                fill="currentColor"
                fillOpacity=".16"
              />
              <rect
                x="64"
                y="12"
                width="44"
                height="54"
                rx="6"
                stroke="currentColor"
                strokeOpacity=".4"
              />
              <path
                d="M71 26h26M71 32h18M71 53h28"
                stroke="currentColor"
                strokeWidth="2"
                opacity=".6"
              />
            </g>
          ))}
          <rect
            x="60"
            y="7"
            width="52"
            height="66"
            rx="6"
            fill="white"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="66"
            y="13"
            width="40"
            height="28"
            rx="3"
            fill="currentColor"
          />
          <path d="m69 38 12-12 8 8 5-5 9 9Z" fill="white" opacity=".6" />
          <circle cx="96" cy="21" r="4" fill="white" />
          <path
            d="M68 49h32M68 55h22"
            stroke="currentColor"
            strokeWidth="2.8"
          />
          {[82, 87, 92].map((x) => (
            <circle
              key={x}
              cx={x}
              cy="65"
              r="1.5"
              fill="currentColor"
              opacity={x === 82 ? 1 : 0.3}
            />
          ))}
        </>
      ) : kind === "Video" ? (
        <>
          <rect
            x="44"
            y="10"
            width="84"
            height="58"
            rx="8"
            fill="white"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <rect
            x="50"
            y="16"
            width="72"
            height="42"
            rx="4"
            fill="currentColor"
          />
          <path
            d="M51 46 79 16H102L62 58H54Q51 58 51 54Z"
            fill="white"
            opacity=".12"
          />
          <path d="m81 26 15 10-15 10Z" fill="white" />
          <rect
            x="31"
            y="55"
            width="110"
            height="18"
            rx="5"
            fill="white"
            stroke="currentColor"
          />
          {Array.from({ length: 12 }, (_, i) => (
            <rect
              key={i}
              x={36 + 8.5 * i}
              y="59"
              width="7"
              height="10"
              rx="1.5"
              fill="currentColor"
              opacity={i < 5 ? 0.33 : i < 9 ? 0.8 : 0.5}
            />
          ))}
          <path d="M74 53v23" stroke="#24213b" strokeWidth="2" />
          <path d="M70 50h8l-4 5Z" fill="#24213b" />
        </>
      ) : kind === "Reel" ? (
        <>
          <g transform="rotate(-8 88 45)">
            <rect
              x="54"
              y="16"
              width="54"
              height="58"
              rx="6"
              fill="currentColor"
              opacity=".2"
            />
          </g>
          <rect
            x="62"
            y="8"
            width="54"
            height="62"
            rx="6"
            fill="white"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M71 18h14M71 28h36M71 35h27M71 42h35M71 49h16"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <rect
            x="44"
            y="48"
            width="84"
            height="24"
            rx="12"
            fill="currentColor"
          />
          {[3, 7, 12, 6, 10, 15, 7, 4, 9, 13, 7, 3, 6, 10, 4, 2].map((v, i) => (
            <path
              key={i}
              stroke="white"
              strokeWidth="2.2"
              d={"M" + (56 + i * 4) + " " + (60 - v / 2) + "v" + v}
            />
          ))}
        </>
      ) : (
        <>
          <g transform="rotate(8 87 42)">
            <rect
              x="65"
              y="6"
              width="41"
              height="69"
              rx="7"
              fill="white"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <rect
              x="69"
              y="10"
              width="33"
              height="60"
              rx="4"
              fill="currentColor"
              opacity=".17"
            />
            <path
              stroke="currentColor"
              strokeWidth="1.6"
              d="M72 15h8m3 0h7m3 0h6"
            />
            <circle cx="81" cy="34" r="10" fill="currentColor" opacity=".35" />
            <path
              d="M69 55q21-21 33-15v26q0 4-4 4H73q-4 0-4-4Z"
              fill="currentColor"
              opacity=".8"
            />
            <path stroke="white" d="M78 65h16" strokeWidth="2" />
          </g>
          <rect
            x="52"
            y="39"
            width="66"
            height="17"
            rx="5"
            fill="white"
            stroke="currentColor"
          />
          <path d="M61 48h10m6 0h32" stroke="currentColor" strokeWidth="2.5" />
          <path
            d="M120 14v12m-6-6h12M51 29v6m-3-3h6"
            stroke="currentColor"
            strokeWidth="2"
          />
        </>
      )}
    </svg>
  );
}
const actions = [
  ["Carousel", "Make a carousel", "Slides and caption"],
  ["Video", "Edit a video", "Choose or drop clips"],
  ["Reel", "Write a reel", "Script and teleprompter"],
  ["Story", "Create a story", "Vertical frames"],
] as const;

export default function Start({
  workspace,
  user,
  account,
}: {
  workspace: string;
  user: string;
  account?: string;
}) {
  const scope = [workspace, user, account].join(":");
  const key = projectKey(user, workspace, "quick", account);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;
    const check = () => {
      void hasSavedCut(key)
        .then((found) => {
          if (active) setSaved(found);
        })
        .catch((failure: unknown) => {
          reportFailure("home.save", failure);
          if (active) setSaved(false);
        });
    };
    check();
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
    };
  }, [key]);
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, go] = useTransition();
  const [over, setOver] = useState(false);
  const [error, say] = useState("");
  function start(files: File[]) {
    if (!files.length || busy) return;
    const error = footageError(files);
    say(error);
    if (error) return;
    queueFootage(scope, { action: "arrange", files, brief: "" });
    go(() => router.push("/reels#quick-cut"));
  }
  return (
    <section
      aria-label="Start creating"
      className={css.start}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (
          !(e.relatedTarget instanceof Node) ||
          !e.currentTarget.contains(e.relatedTarget)
        )
          setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        start(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        type="file"
        hidden
        accept="video/*"
        multiple
        ref={picker}
        aria-label="Choose videos to edit"
        onChange={(e) => {
          start(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <div className={css.tiles}>
        {actions.map(([kind, title, note]) => {
          const content = (
            <>
              <span className={css.art}>
                <Artwork kind={kind} />
              </span>
              <span className={css.name}>
                {title}
                <ArrowUpRight size={16} />
              </span>
              <span className={css.note}>
                {kind === "Video" && busy ? "Opening Reel Studio…" : note}
              </span>
            </>
          );
          return kind === "Video" ? (
            <button
              className={css.tile + " " + css.Video}
              key={kind}
              type="button"
              aria-label={title}
              disabled={busy}
              onClick={() => picker.current?.click()}
            >
              {content}
            </button>
          ) : (
            <CreateButton
              key={kind}
              className={css.tile + " " + css[kind]}
              seed={{ format: kind, title: "" }}
            >
              {content}
            </CreateButton>
          );
        })}
      </div>
      {saved && (
        <button
          type="button"
          className={"secondary " + css.reopen}
          disabled={busy}
          onClick={() => {
            queueFootage(scope, { action: "restore" });
            go(() => router.push("/reels#quick-cut"));
          }}
        >
          <Laptop size={19} /> Reopen saved cut <span>On this device</span>
          <ArrowUpRight size={16} />
        </button>
      )}
      {over && (
        <div className={css.drop}>
          <Upload size={26} />
          Drop up to 10 videos to start a rough cut
        </div>
      )}
      {error && (
        <div role="alert" className={css.error}>
          <Film size={17} />
          {error}
        </div>
      )}
    </section>
  );
}
