"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { ToolPreview, stages } from "./tool-preview";
import { RadarPreview } from "./radar-preview";
export function Tour() {
  const [stage, setStage] = useState(0);
  const item = stages[stage];
  return (
    <section id="tour" className="scroll-mt-20 border-b border-border">
      <div className="mx-auto w-full max-w-[1120px] px-5 py-16 sm:px-8 sm:py-24">
        <div className="max-w-[62ch]">
          <p className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-muted-foreground">
            <span className="h-px w-8 bg-primary/60"></span>The tour
          </p>
          <h2 className="mt-4 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] font-medium leading-[1.04] tracking-[-0.03em]">
            Four stages. One studio.
          </h2>
          <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-muted-foreground">
            Every tool in here moves a post one step closer to money, on the
            hours you have between clients. Walk it in order, or jump to the
            part you are missing.
          </p>
        </div>
        <div
          aria-label="Product tour"
          className="mt-9 flex gap-1.5 overflow-x-auto pb-1"
        >
          <button
            type="button"
            className="min-w-[178px] flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary border-primary/40 bg-card shadow-sm"
            aria-pressed={stage === 0}
            onClick={() => setStage(0)}
          >
            <span className="block font-mono text-[8.5px] uppercase tracking-[0.18em] text-primary">
              01 · Research
            </span>
            <span className="mt-1 block truncate text-[12.5px] font-medium text-foreground">
              Find what is already working
            </span>
          </button>
          <button
            type="button"
            className="min-w-[178px] flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary border-border bg-transparent hover:border-foreground/20"
            aria-pressed={stage === 1}
            onClick={() => setStage(1)}
          >
            <span className="block font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
              02 · Create
            </span>
            <span className="mt-1 block truncate text-[12.5px] text-muted-foreground">
              Make it look like you
            </span>
          </button>
          <button
            type="button"
            className="min-w-[178px] flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary border-border bg-transparent hover:border-foreground/20"
            aria-pressed={stage === 2}
            onClick={() => setStage(2)}
          >
            <span className="block font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
              03 · Publish
            </span>
            <span className="mt-1 block truncate text-[12.5px] text-muted-foreground">
              Plan a week in ten minutes
            </span>
          </button>
          <button
            type="button"
            className="min-w-[178px] flex-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary border-border bg-transparent hover:border-foreground/20"
            aria-pressed={stage === 3}
            onClick={() => setStage(3)}
          >
            <span className="block font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
              04 · Convert
            </span>
            <span className="mt-1 block truncate text-[12.5px] text-muted-foreground">
              The DMs and comments answer themselves
            </span>
          </button>
        </div>
        <div className="mt-8 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:gap-12">
          <div className="fx">
            <h3 className="font-display text-[clamp(1.5rem,2.6vw,2rem)] font-medium leading-[1.08] tracking-[-0.025em]">
              {item.title}
            </h3>
            <p className="mt-3 max-w-[46ch] text-[14px] leading-relaxed text-muted-foreground">
              {item.body}
            </p>
            <ul className="mt-5 space-y-2">
              {item.list.map((point) => (
                <li className="flex items-center gap-2 text-[13px]" key={point}>
                  <Check size={15} className="text-primary" />
                  {point}
                </li>
              ))}
            </ul>
            <div className="mt-7 flex items-center gap-2">
              <button
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 border border-input bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground h-8 rounded-md px-3 text-xs"
                type="button"
                aria-label="Previous stage"
                disabled={stage === 0}
                onClick={() => setStage(stage - 1)}
              >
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
                  className="lucide lucide-arrow-left h-3.5 w-3.5"
                >
                  <path d="m12 19-7-7 7-7"></path>
                  <path d="M19 12H5"></path>
                </svg>
              </button>
              <button
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 border border-input bg-transparent shadow-sm hover:bg-accent hover:text-accent-foreground h-8 rounded-md px-3 text-xs"
                type="button"
                aria-label="Next stage"
                disabled={stage === 3}
                onClick={() => setStage(stage + 1)}
              >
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
                  className="lucide lucide-arrow-right h-3.5 w-3.5"
                >
                  <path d="M5 12h14"></path>
                  <path d="m12 5 7 7-7 7"></path>
                </svg>
              </button>
              <span className="ml-1 font-mono text-[9.5px] tracking-[0.16em] text-muted-foreground">
                0{stage + 1} / 04
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 shadow-[0_24px_60px_-46px_rgba(15,23,42,0.45)] sm:p-5">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-2.5">
              <span className="font-mono text-[8.5px] uppercase tracking-[0.18em] text-muted-foreground">
                Live preview
              </span>
              <span className="flex items-center gap-1.5">
                <i className="pulse-dot h-1.5 w-1.5 rounded-full bg-sage"></i>
                <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-muted-foreground">
                  {item.name}
                </span>
              </span>
            </div>
            {stage === 0 ? (
              <RadarPreview />
            ) : (
              <ToolPreview index={item.index} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
