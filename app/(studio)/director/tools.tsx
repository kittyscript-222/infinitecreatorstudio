"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
  ChevronDown,
  FilePenLine,
  Dna,
  ShieldCheck,
  Fingerprint,
  Radar,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import css from "./director.module.css";

const tools = {
  lab: [
    FilePenLine,
    "Post ideas",
    "Select a day to see the recommended post. Keep it, skip it, or draft a carousel or reel with three hooks.",
  ],
  experiments: [
    ChartNoAxesColumn,
    "Title tests",
    "See which titles did better in past posts and plan a follow-up test.",
  ],
  brain: [
    Fingerprint,
    "Brand Brain",
    "Open your story vault, record a memory or set your audience and writing preferences.",
  ],
  dna: [
    Dna,
    "Creative DNA",
    "Compare hooks, study references and see which patterns shape future drafts.",
  ],
  quality: [
    ShieldCheck,
    "Quality",
    "Set writing rules, inspect corrections and test the rules against saved work.",
  ],
  watch: [
    Radar,
    "Watchlist",
    "Compare a public post with its creator’s usual views and develop your own angle.",
  ],
  results: [
    ReceiptText,
    "Revenue",
    "Log leads and bookings by post, then review sales by month.",
  ],
  margin: [
    Wallet,
    "Client margin",
    "Subtract time and expenses from a client’s monthly fee to estimate profit.",
  ],
} as const;
type Tool = keyof typeof tools;
const Active = createContext<Tool>("lab");

export function Tools({
  children,
  watch,
  results,
  margin,
}: {
  children: ReactNode;
  watch: boolean;
  results: boolean;
  margin: boolean;
}) {
  const available = {
    lab: true,
    experiments: true,
    brain: true,
    dna: true,
    quality: true,
    watch,
    results,
    margin,
  };
  const names = (Object.keys(tools) as Tool[]).filter(
    (name) => available[name],
  );
  const [selected, select] = useState<Tool>("lab");
  const current = available[selected] ? selected : "lab";
  const query = useSearchParams().toString();
  const guide = useRef<HTMLDetailsElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    function readHash() {
      const key = window.location.hash.slice(1) as Tool;
      select(Object.hasOwn(tools, key) ? key : "lab");
    }
    function followLink() {
      readHash();
      navigation.current?.scrollIntoView({ block: "start" });
    }
    readHash();
    window.addEventListener("hashchange", followLink);
    window.addEventListener("popstate", readHash);
    return () => {
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("popstate", readHash);
    };
  }, [query]);
  function jump(name: Tool) {
    if (guide.current) guide.current.open = false;
    select(name);
    if (window.location.hash !== "#" + name)
      window.history.pushState(null, "", "#" + name);
    navigation.current
      ?.querySelector<HTMLAnchorElement>('[href="#' + name + '"]')
      ?.focus({ preventScroll: true });
    if ((navigation.current?.getBoundingClientRect().top ?? 0) < 64)
      navigation.current?.scrollIntoView({ block: "start" });
  }
  return (
    <>
      <div>
        <nav
          aria-label="Content Director tools"
          ref={navigation}
          className={css.tools}
        >
          {names.map((name) => {
            const [Icon, label] = tools[name];
            return (
              <a
                href={"#" + name}
                key={name}
                aria-current={name === current ? "location" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
                  e.preventDefault();
                  jump(name);
                }}
              >
                <Icon size={17} aria-hidden />
                {label}
              </a>
            );
          })}
        </nav>
        <details ref={guide} className={css.guide}>
          <summary>
            <BookOpen size={17} aria-hidden />
            How to use Content Director
            <ChevronDown size={16} aria-hidden />
          </summary>
          <div>
            {names.map((name) => {
              const [, label, hint] = tools[name];
              return (
                <button type="button" key={name} onClick={() => jump(name)}>
                  <strong>
                    {label}
                    <ArrowRight size={15} aria-hidden />
                  </strong>
                  <span>{hint}</span>
                </button>
              );
            })}
          </div>
        </details>
      </div>
      <Active.Provider value={current}>{children}</Active.Provider>
    </>
  );
}

// Keep idea choices and form inputs mounted when switching tools.
export function Pane({ name, children }: { name: Tool; children: ReactNode }) {
  return (
    <div hidden={useContext(Active) !== name} className={css.pane}>
      {children}
    </div>
  );
}

export function useDnaTab() {
  return useContext(Active) === "dna";
}
export function useQualityTab() {
  return useContext(Active) === "quality";
}
