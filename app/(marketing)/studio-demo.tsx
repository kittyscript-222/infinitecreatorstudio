"use client";
import { useState } from "react";
import { ToolPreview } from "./tool-preview";
import { RadarPreview } from "./radar-preview";
const titles = [
  "Overview",
  "Trend Radar",
  "Idea Bank",
  "Carousels",
  "Image Library",
  "Reel Studio",
  "Planner",
  "Performance",
  "AI agents",
  "Pipeline",
  "Audience",
  "Train your voice",
  "Automations",
  "Plan",
];
export function StudioDemo() {
  const [trail, setTrail] = useState<number[]>([]);
  const active = trail.at(-1) ?? 0;
  function open(i: number) {
    if (active !== i) setTrail((t) => [...t.slice(-40), i]);
  }
  return (
    <div className="fx fx-3 mt-12 sm:mt-16">
      <div className="select-none overflow-hidden rounded-xl border border-border bg-card shadow-[0_40px_90px_-50px_rgba(15,23,42,0.55)]">
        <div className="flex h-9 items-center gap-1.5 border-b border-border bg-muted/70 px-3">
          <i className="h-2 w-2 rounded-full bg-foreground/15"></i>
          <i className="h-2 w-2 rounded-full bg-foreground/15"></i>
          <i className="h-2 w-2 rounded-full bg-foreground/15"></i>
          <span className="mx-auto rounded-full border border-border bg-card px-3 py-0.5 font-mono text-[8.5px] tracking-[0.06em] text-muted-foreground">
            infinitecreatorstudio.io
          </span>
        </div>
        <div className="flex items-center gap-2 border-b border-border bg-card px-3 py-1.5">
          <button
            type="button"
            aria-label="Back"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[8px] transition-colors cursor-not-allowed border-border/60 text-muted-foreground/40"
            disabled={!trail.length}
            onClick={() => setTrail((t) => t.slice(0, -1))}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-arrow-left h-2.5 w-2.5"
            >
              <path d="m12 19-7-7 7-7"></path>
              <path d="M19 12H5"></path>
            </svg>
            <span className="hidden sm:inline">Back</span>
          </button>
          <span className="min-w-0 truncate font-mono text-[8px] uppercase tracking-[0.16em] text-muted-foreground">
            Studio <span className="px-1 text-foreground/25">/</span>
            <span className="text-foreground">{titles[active]}</span>
          </span>
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <input
              type="search"
              placeholder="Search everything"
              aria-label="Find a studio tool"
              list="tool-list"
              onChange={(e) => {
                const i = titles.indexOf(e.target.value);
                if (i >= 0) {
                  open(i);
                  e.target.value = "";
                }
              }}
              className="hidden rounded-full border border-border px-2 py-0.5 text-[7.5px] text-muted-foreground sm:flex"
            />
            <datalist id="tool-list">
              {titles.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            <span className="rounded-full border border-primary/30 bg-primary/8 px-2 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] text-primary">
              412 cr
            </span>
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-rail font-mono text-[6px] font-semibold text-white">
              IC
            </span>
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-b border-border bg-muted/40 px-3 py-2 sm:hidden">
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] border-border/60 bg-card/50 text-muted-foreground/40"
            disabled={!trail.length}
            onClick={() => setTrail((t) => t.slice(0, -1))}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="lucide lucide-arrow-left h-2.5 w-2.5"
            >
              <path d="m12 19-7-7 7-7"></path>
              <path d="M19 12H5"></path>
            </svg>
            Back
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-primary/40 bg-primary/8 text-primary"
            aria-pressed={active === 0}
            onClick={() => open(0)}
          >
            Overview
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 1}
            onClick={() => open(1)}
          >
            Trend Radar
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 2}
            onClick={() => open(2)}
          >
            Idea Bank
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 3}
            onClick={() => open(3)}
          >
            Carousels
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 4}
            onClick={() => open(4)}
          >
            Image Library
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 5}
            onClick={() => open(5)}
          >
            Reel Studio
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 6}
            onClick={() => open(6)}
          >
            Planner
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 7}
            onClick={() => open(7)}
          >
            Performance
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 8}
            onClick={() => open(8)}
          >
            AI agents
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 9}
            onClick={() => open(9)}
          >
            Pipeline
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 10}
            onClick={() => open(10)}
          >
            Audience
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 11}
            onClick={() => open(11)}
          >
            Train your voice
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 12}
            onClick={() => open(12)}
          >
            Automations
          </button>
          <button
            type="button"
            className="shrink-0 rounded-full border px-2.5 py-1 font-mono text-[8px] uppercase tracking-[0.12em] transition-colors border-border bg-card text-muted-foreground"
            aria-pressed={active === 13}
            onClick={() => open(13)}
          >
            Plan
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[178px_1fr]">
          <div className="hidden flex-col border-r border-rail-border bg-rail px-3 py-3 sm:flex">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary ring-1 ring-inset ring-primary/40">
                <svg
                  viewBox="0 0 48 48"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className="shrink-0 h-2.5 w-auto text-primary-foreground"
                >
                  <circle cx="24" cy="24" r="21"></circle>
                  <path d="M24 24c-3.1-4.1-6.1-6.2-9.2-6.2a6.2 6.2 0 0 0 0 12.4c3.1 0 6.1-2.1 9.2-6.2Zm0 0c3.1 4.1 6.1 6.2 9.2 6.2a6.2 6.2 0 0 0 0-12.4c-3.1 0-6.1 2.1-9.2 6.2Z"></path>
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-heading text-[9px] font-extrabold leading-none tracking-[-0.03em] text-white">
                  Infinite Creator
                </span>
                <span className="mt-0.5 block font-mono text-[6.5px] uppercase tracking-[0.24em] text-rail-muted">
                  Studio
                </span>
              </span>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary bg-primary/15 font-medium text-white"
                aria-pressed={active === 0}
                onClick={() => open(0)}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="lucide lucide-layout-dashboard h-3 w-3 shrink-0 text-primary"
                >
                  <rect width="7" height="9" x="3" y="3" rx="1"></rect>
                  <rect width="7" height="5" x="14" y="3" rx="1"></rect>
                  <rect width="7" height="9" x="14" y="12" rx="1"></rect>
                  <rect width="7" height="5" x="3" y="16" rx="1"></rect>
                </svg>
                <span className="truncate">Overview</span>
              </button>
              <div>
                <p className="px-2 pb-0.5 font-mono text-[7px] uppercase tracking-[0.18em] text-rail-muted/80">
                  01 · Research
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 1}
                    onClick={() => open(1)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-radar h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"></path>
                      <path d="M4 6h.01"></path>
                      <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"></path>
                      <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"></path>
                      <path d="M12 18h.01"></path>
                      <path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"></path>
                      <circle cx="12" cy="12" r="2"></circle>
                      <path d="m13.41 10.59 5.66-5.66"></path>
                    </svg>
                    <span className="truncate">Trend Radar</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 2}
                    onClick={() => open(2)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-lightbulb h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"></path>
                      <path d="M9 18h6"></path>
                      <path d="M10 22h4"></path>
                    </svg>
                    <span className="truncate">Idea Bank</span>
                    <span className="ml-auto rounded-full bg-primary/20 px-1 py-0.5 font-mono text-[7px] font-semibold leading-none text-primary">
                      89
                    </span>
                  </button>
                </div>
              </div>
              <div>
                <p className="px-2 pb-0.5 font-mono text-[7px] uppercase tracking-[0.18em] text-rail-muted/80">
                  02 · Create
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 3}
                    onClick={() => open(3)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-layout-grid h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <rect width="7" height="7" x="3" y="3" rx="1"></rect>
                      <rect width="7" height="7" x="14" y="3" rx="1"></rect>
                      <rect width="7" height="7" x="14" y="14" rx="1"></rect>
                      <rect width="7" height="7" x="3" y="14" rx="1"></rect>
                    </svg>
                    <span className="truncate">Carousels</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 4}
                    onClick={() => open(4)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-images h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M18 22H4a2 2 0 0 1-2-2V6"></path>
                      <path d="m22 13-1.296-1.296a2.41 2.41 0 0 0-3.408 0L11 18"></path>
                      <circle cx="12" cy="8" r="2"></circle>
                      <rect width="16" height="16" x="6" y="2" rx="2"></rect>
                    </svg>
                    <span className="truncate">Image Library</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 5}
                    onClick={() => open(5)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-clapperboard h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z"></path>
                      <path d="m6.2 5.3 3.1 3.9"></path>
                      <path d="m12.4 3.4 3.1 4"></path>
                      <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"></path>
                    </svg>
                    <span className="truncate">Reel Studio</span>
                  </button>
                </div>
              </div>
              <div>
                <p className="px-2 pb-0.5 font-mono text-[7px] uppercase tracking-[0.18em] text-rail-muted/80">
                  03 · Publish
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 6}
                    onClick={() => open(6)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-calendar-days h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M8 2v4"></path>
                      <path d="M16 2v4"></path>
                      <rect width="18" height="18" x="3" y="4" rx="2"></rect>
                      <path d="M3 10h18"></path>
                      <path d="M8 14h.01"></path>
                      <path d="M12 14h.01"></path>
                      <path d="M16 14h.01"></path>
                      <path d="M8 18h.01"></path>
                      <path d="M12 18h.01"></path>
                      <path d="M16 18h.01"></path>
                    </svg>
                    <span className="truncate">Planner</span>
                    <span className="ml-auto rounded-full bg-primary/20 px-1 py-0.5 font-mono text-[7px] font-semibold leading-none text-primary">
                      3
                    </span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 7}
                    onClick={() => open(7)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-chart-column h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M3 3v16a2 2 0 0 0 2 2h16"></path>
                      <path d="M18 17V9"></path>
                      <path d="M13 17V5"></path>
                      <path d="M8 17v-3"></path>
                    </svg>
                    <span className="truncate">Performance</span>
                  </button>
                </div>
              </div>
              <div>
                <p className="px-2 pb-0.5 font-mono text-[7px] uppercase tracking-[0.18em] text-rail-muted/80">
                  04 · Convert
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 8}
                    onClick={() => open(8)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-message-square h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                    <span className="truncate">AI agents</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 9}
                    onClick={() => open(9)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-users h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                      <circle cx="9" cy="7" r="4"></circle>
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                      <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                    </svg>
                    <span className="truncate">Pipeline</span>
                    <span className="ml-auto rounded-full bg-primary/20 px-1 py-0.5 font-mono text-[7px] font-semibold leading-none text-primary">
                      4
                    </span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 10}
                    onClick={() => open(10)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-mail h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <rect width="20" height="16" x="2" y="4" rx="2"></rect>
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"></path>
                    </svg>
                    <span className="truncate">Audience</span>
                  </button>
                </div>
              </div>
              <div>
                <p className="px-2 pb-0.5 font-mono text-[7px] uppercase tracking-[0.18em] text-rail-muted/80">
                  Setup
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 11}
                    onClick={() => open(11)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-sparkles h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path>
                      <path d="M20 3v4"></path>
                      <path d="M22 5h-4"></path>
                      <path d="M4 17v2"></path>
                      <path d="M5 18H3"></path>
                    </svg>
                    <span className="truncate">Train your voice</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 12}
                    onClick={() => open(12)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-zap h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"></path>
                    </svg>
                    <span className="truncate">Automations</span>
                  </button>
                  <button
                    type="button"
                    className="relative flex w-full items-center gap-2 rounded-md px-2 py-[4px] text-left text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary text-rail-foreground/70 hover:bg-white/5 hover:text-white"
                    aria-pressed={active === 13}
                    onClick={() => open(13)}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="lucide lucide-credit-card h-3 w-3 shrink-0 text-rail-muted"
                    >
                      <rect width="20" height="14" x="2" y="5" rx="2"></rect>
                      <line x1="2" x2="22" y1="10" y2="10"></line>
                    </svg>
                    <span className="truncate">Plan</span>
                  </button>
                </div>
              </div>
            </div>
            <div className="mt-auto space-y-1.5 border-t border-rail-border pt-2.5">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 rounded-md border border-rail-border bg-rail-raised px-2 py-1.5 text-left"
                onClick={() => open(13)}
              >
                <span className="flex items-center gap-1.5 text-[9.5px] text-rail-foreground">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="24"
                    height="24"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="lucide lucide-coins h-3 w-3 text-primary"
                  >
                    <circle cx="8" cy="8" r="6"></circle>
                    <path d="M18.09 10.37A6 6 0 1 1 10.34 18"></path>
                    <path d="M7 6h1v4"></path>
                    <path d="m16.71 13.88.7.71-2.82 2.82"></path>
                  </svg>
                  412 credits
                </span>
                <span className="font-mono text-[7.5px] uppercase tracking-[0.14em] text-primary">
                  Top up
                </span>
              </button>
              <div className="rounded-md border border-rail-border bg-rail-raised px-2 py-1.5">
                <span className="block font-mono text-[7px] uppercase tracking-[0.14em] text-rail-muted">
                  Auto-pilot
                </span>
                <span className="mt-0.5 block text-[8.5px] leading-snug text-rail-foreground/70">
                  Researched 6 trends an hour ago.
                </span>
              </div>
            </div>
          </div>
          <div className="min-w-0 px-4 py-4 sm:min-h-[520px] sm:px-5 sm:py-5">
            <div className="fx">
              {active === 0 ? (
                <div>
                  <header className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[7px] uppercase tracking-[0.16em] text-muted-foreground">
                        Overview
                      </p>
                      <h3 className="mt-1 font-heading text-[17px] leading-[1.1] tracking-[-0.03em]">
                        Good morning, Nadia
                      </h3>
                      <p className="mt-1 line-clamp-2 max-w-[64ch] text-[9.5px] leading-relaxed text-muted-foreground">
                        Every post has one job: grow the audience, build the
                        brand, or make sales.
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                      <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-primary/30 bg-primary/8 text-primary">
                        412 credits
                      </span>
                    </div>
                  </header>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                      <p className="font-mono text-[6.5px] uppercase tracking-[0.1em] text-muted-foreground">
                        Scheduled this week
                      </p>
                      <p className="mt-1 text-[16px] leading-none tracking-[-0.02em]">
                        3
                      </p>
                      <p className="mt-1 text-[7.5px] leading-tight text-muted-foreground">
                        Of 5 planned
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                      <p className="font-mono text-[6.5px] uppercase tracking-[0.1em] text-muted-foreground">
                        Ideas in the bank
                      </p>
                      <p className="mt-1 text-[16px] leading-none tracking-[-0.02em]">
                        89
                      </p>
                      <p className="mt-1 text-[7.5px] leading-tight text-muted-foreground">
                        12 scored above 85
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                      <p className="font-mono text-[6.5px] uppercase tracking-[0.1em] text-muted-foreground">
                        Published this month
                      </p>
                      <p className="mt-1 text-[16px] leading-none tracking-[-0.02em]">
                        4
                      </p>
                      <p className="mt-1 text-[7.5px] leading-tight text-muted-foreground">
                        38.4k reach
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                      <p className="font-mono text-[6.5px] uppercase tracking-[0.1em] text-muted-foreground">
                        Booked calls
                      </p>
                      <p className="mt-1 text-[16px] leading-none tracking-[-0.02em]">
                        9
                      </p>
                      <p className="mt-1 text-[7.5px] leading-tight text-muted-foreground">
                        From DMs
                      </p>
                    </div>
                  </div>
                  <p className="mt-3.5 font-mono text-[7.5px] uppercase tracking-[0.18em] text-muted-foreground">
                    Next up
                  </p>
                  <div className="mt-1.5 divide-y divide-border border-y border-border">
                    <div className="flex items-start gap-3 py-2">
                      <span className="w-[58px] shrink-0 font-mono text-[7.5px] uppercase leading-tight tracking-[0.06em] text-muted-foreground">
                        Sun 13 · 13:00
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-medium">
                          Why your best hooks die at second two
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-[9px] text-muted-foreground">
                          The first line does all the work. Here is the rewrite
                          that holds a stranger past the scroll.
                        </span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 sm:flex">
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-primary/30 bg-primary/8 text-primary">
                          Grow
                        </span>
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-border text-muted-foreground">
                          Instagram
                        </span>
                      </span>
                    </div>
                    <div className="flex items-start gap-3 py-2">
                      <span className="w-[58px] shrink-0 font-mono text-[7.5px] uppercase leading-tight tracking-[0.06em] text-muted-foreground">
                        Wed 16 · 04:00
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-medium">
                          Audit your offer before January
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-[9px] text-muted-foreground">
                          Three questions that tell you whether the offer is
                          unclear or just unseen.
                        </span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 sm:flex">
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-sage/30 bg-sage-soft text-sage">
                          Sell
                        </span>
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-border text-muted-foreground">
                          TikTok
                        </span>
                      </span>
                    </div>
                    <div className="flex items-start gap-3 py-2">
                      <span className="w-[58px] shrink-0 font-mono text-[7.5px] uppercase leading-tight tracking-[0.06em] text-muted-foreground">
                        Fri 18 · 07:00
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-medium">
                          Stop posting until you pick a lane
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-[9px] text-muted-foreground">
                          A feed that talks to everyone converts no one. Pick
                          the person, then the promise.
                        </span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 sm:flex">
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-sage/30 bg-sage-soft text-sage">
                          Sell
                        </span>
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-border text-muted-foreground">
                          Instagram
                        </span>
                      </span>
                    </div>
                    <div className="flex items-start gap-3 py-2">
                      <span className="w-[58px] shrink-0 font-mono text-[7.5px] uppercase leading-tight tracking-[0.06em] text-muted-foreground">
                        Sat 19 · 09:30
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[10.5px] font-medium">
                          The sentence that ends the scroll
                        </span>
                        <span className="mt-0.5 line-clamp-1 block text-[9px] text-muted-foreground">
                          A story piece pulled from your own notes, no advice
                          attached.
                        </span>
                      </span>
                      <span className="hidden shrink-0 items-center gap-1 sm:flex">
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-border text-muted-foreground">
                          Brand
                        </span>
                        <span className="inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-[0.1em] border-border text-muted-foreground">
                          Instagram
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-background px-2.5 py-2">
                      <p className="font-mono text-[6.5px] uppercase tracking-[0.12em] text-muted-foreground">
                        This week&apos;s mix
                      </p>
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="w-8 shrink-0 text-[8.5px] text-muted-foreground">
                            Grow
                          </span>
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                            <span
                              className="block h-full rounded-full bg-primary"
                              style={{ width: "41%" }}
                            ></span>
                          </span>
                          <span className="w-5 shrink-0 text-right font-mono text-[7px] text-muted-foreground">
                            41%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-8 shrink-0 text-[8.5px] text-muted-foreground">
                            Brand
                          </span>
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                            <span
                              className="block h-full rounded-full bg-primary/40"
                              style={{ width: "29%" }}
                            ></span>
                          </span>
                          <span className="w-5 shrink-0 text-right font-mono text-[7px] text-muted-foreground">
                            29%
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-8 shrink-0 text-[8.5px] text-muted-foreground">
                            Sell
                          </span>
                          <span className="h-1 flex-1 overflow-hidden rounded-full bg-secondary">
                            <span
                              className="block h-full rounded-full bg-sage"
                              style={{ width: "30%" }}
                            ></span>
                          </span>
                          <span className="w-5 shrink-0 text-right font-mono text-[7px] text-muted-foreground">
                            30%
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg border border-attention/30 bg-attention-soft px-2.5 py-2">
                      <div className="flex items-center justify-between">
                        <p className="flex items-center gap-1 font-mono text-[6.5px] uppercase tracking-[0.12em] text-attention">
                          <span className="pulse-dot h-1 w-1 rounded-full bg-attention"></span>
                          Needs you
                        </p>
                        <span className="font-mono text-[6.5px] tracking-[0.08em] text-attention/70">
                          2 open
                        </span>
                      </div>
                      <div className="mt-1.5 space-y-[3px]">
                        <button
                          type="button"
                          className="group flex w-full items-center gap-1.5 rounded-[3px] py-[3px] pl-1.5 pr-1 text-left transition-colors hover:bg-background focus-visible:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-attention"
                          onClick={() => open(3)}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="lucide lucide-file-text h-2.5 w-2.5 shrink-0 text-primary"
                          >
                            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"></path>
                            <path d="M14 2v4a2 2 0 0 0 2 2h4"></path>
                            <path d="M10 9H8"></path>
                            <path d="M16 13H8"></path>
                            <path d="M16 17H8"></path>
                          </svg>
                          <span className="min-w-0 flex-1 truncate text-[9px]">
                            2 drafts still unpublished
                          </span>
                          <span className="shrink-0 font-mono text-[6px] uppercase tracking-[0.08em] text-muted-foreground">
                            Written this week
                          </span>
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="lucide lucide-chevron-right h-2 w-2 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-attention"
                          >
                            <path d="m9 18 6-6-6-6"></path>
                          </svg>
                        </button>
                        <button
                          type="button"
                          className="group flex w-full items-center gap-1.5 rounded-[3px] py-[3px] pl-1.5 pr-1 text-left transition-colors hover:bg-background focus-visible:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-attention"
                          onClick={() => open(9)}
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="lucide lucide-message-square h-2.5 w-2.5 shrink-0 text-attention"
                          >
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                          </svg>
                          <span className="min-w-0 flex-1 truncate text-[9px]">
                            @nadia.k stalled 6 days
                          </span>
                          <span className="shrink-0 font-mono text-[6px] uppercase tracking-[0.08em] text-muted-foreground">
                            Price objection
                          </span>
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="lucide lucide-chevron-right h-2 w-2 shrink-0 text-muted-foreground/40 transition-colors group-hover:text-attention"
                          >
                            <path d="m9 18 6-6-6-6"></path>
                          </svg>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : active === 1 ? (
                <RadarPreview />
              ) : (
                <ToolPreview index={active} />
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-2.5 text-center font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted-foreground">
        Every page is in there · click the rail to walk the studio
      </p>
    </div>
  );
}
