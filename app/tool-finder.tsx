"use client";
import { reportFailure } from "@/lib/failures";
import { useEffect, useRef, useState, type KeyboardEvent as Key } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Search,
  X,
  ArrowUpRight,
  Compass,
  Bookmark,
  GalleryHorizontal,
  Clapperboard,
  Radar,
} from "lucide-react";
import {
  workPath,
  formatName,
  reviewLabels,
  type WorkItem,
} from "@/lib/work-links";
import { studioMap, findTools } from "./studio-map";
import css from "./finder.module.css";

type Scope = { user: string; workspace: string; account: string };
type Props = Scope & { member: boolean; active: string; handle?: string };
type Result = { term: string; items: WorkItem[]; error?: string };
const icons = {
  carousel: GalleryHorizontal,
  idea: Bookmark,
  trend: Radar,
  reel: Clapperboard,
};

function useWorkSearch(
  visible: boolean,
  term: string,
  { workspace, account, user }: Scope,
) {
  const [result, show] = useState<Result>();
  useEffect(() => {
    if (!visible) {
      show(undefined);
      return;
    }
    const controller = new AbortController(),
      signal = controller.signal;
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch("/api/studio-search", {
            method: "POST",
            cache: "no-store",
            redirect: "error",
            signal,
            body: new URLSearchParams({ workspace, account, user, term }),
          });
          if (res.status === 409) {
            if (!signal.aborted)
              show({
                term,
                items: [],
                error:
                  "Your active account changed. Reload to search its content.",
              });
            return;
          }
          if (!res.ok) throw Error();
          const items: WorkItem[] = await res.json();
          if (!signal.aborted) show({ term, items });
        } catch (failure) {
          if (!signal.aborted) reportFailure("finder.search", failure);
          if (!signal.aborted)
            show({
              term,
              items: [],
              error: "Couldn’t load your posts. You can still search tools.",
            });
        }
      },
      term ? 200 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, workspace, account, user, term]);
  return visible && result?.term === term ? result : undefined;
}

export default function ToolFinder(props: Props) {
  const { member, active, handle } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, set] = useState("");
  const [visible, display] = useState(false);
  const path = usePathname();
  const all = studioMap(member);
  const current =
    all.find((t) => t.href === path) ?? all.find((t) => t.href === active);
  const results = findTools(all, query);
  const term = query.trim();
  const work = useWorkSearch(visible, term, props);
  function open() {
    display(true);
    dialog.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !e.altKey &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        open();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  function navigate(e: Key<HTMLDialogElement>) {
    if (e.nativeEvent.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
    const links = Array.from(e.currentTarget.querySelectorAll("a"));
    if (e.key === "Enter" && e.target === input.current && term) {
      e.preventDefault();
      links[0]?.click();
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && links.length) {
      e.preventDefault();
      const i = links.indexOf(e.target as HTMLAnchorElement);
      const next =
        e.key === "ArrowDown"
          ? links[i + 1]
          : i < 0
            ? links.at(-1)
            : links[i - 1];
      (next ?? input.current)?.focus();
    }
  }
  const close = () => dialog.current?.close();
  const tools = results.map((t) => (
    <Link key={t.href} href={t.href} prefetch={false} onClick={close}>
      <div>
        <strong>{t.name}</strong>
        <span>{t.description}</span>
      </div>
      <ArrowUpRight size={17} />
    </Link>
  ));
  const first = term ? Math.min(3, tools.length) : 0;
  return (
    <>
      <button
        className={"secondary " + css.trigger}
        onClick={open}
        type="button"
        aria-label="Search studio"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <Search size={16} /> Search studio <kbd>⌘ / Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className={"studio-dialog " + css.finder}
        aria-label="Search studio"
        onKeyDown={navigate}
        onClose={() => {
          set("");
          display(false);
        }}
      >
        <div className={css.search}>
          <Search size={20} />
          <input
            type="search"
            ref={input}
            placeholder="Search posts, ideas and tools"
            aria-label="Search posts, ideas and tools"
            autoComplete="off"
            maxLength={120}
            value={query}
            onChange={(e) => set(e.target.value)}
          />
          <button
            className="secondary small"
            onClick={close}
            aria-label="Close search"
          >
            <X size={18} />
          </button>
        </div>
        <div className={css.results} key={term}>
          {visible && (
            <>
              <span className="sr-only" role="status">
                {results.length} tools.{" "}
                {work
                  ? work.error || work.items.length + " posts"
                  : "Searching posts"}
              </span>
              {first > 0 && (
                <>
                  <div className="eyebrow">Tools</div>
                  {tools.slice(0, first)}
                </>
              )}
              {(!work || work.error || work.items.length > 0) && (
                <>
                  <div className="eyebrow">
                    {term ? "My content" : "Recent work"} ·{" "}
                    {handle ? "@" + handle : "All accounts"}
                  </div>
                  {!work ? (
                    <div className={css.message}>Searching posts…</div>
                  ) : work.error ? (
                    <div className={css.message}>{work.error}</div>
                  ) : (
                    work.items.map((item) => {
                      const Icon = icons[item.kind];
                      return (
                        <Link
                          key={item.id}
                          className={css.work}
                          href={workPath(item)}
                          prefetch={false}
                          onClick={close}
                        >
                          <div className={css.symbol}>
                            <Icon size={18} />
                          </div>
                          <div>
                            <strong>{item.title}</strong>
                            <span>
                              {formatName(item)} · {reviewLabels[item.review]}
                            </span>
                          </div>
                          <ArrowUpRight size={17} />
                        </Link>
                      );
                    })
                  )}
                </>
              )}
              {!term &&
                current &&
                !work?.items.length &&
                work &&
                !work.error && (
                  <div className={css.here}>
                    <span className="eyebrow blue">
                      <Compass size={15} /> {current.name}
                    </span>
                    <p>{current.description}</p>
                  </div>
                )}
              {!tools.length && work && !work.items.length && !work.error && (
                <div className={css.here}>
                  <strong>
                    No matches {handle ? "for @" + handle : "in this studio"}
                  </strong>
                  <p>
                    Try a few words from a title, caption or topic. You can also
                    look for a tool like “slides” or “calendar”.
                  </p>
                </div>
              )}
              {term && tools.length > first && (
                <>
                  <div className="eyebrow">More tools</div>
                  {tools.slice(first)}
                </>
              )}
              {!term &&
                tools.map((tool, i) => (
                  <div key={results[i].href}>
                    {results[i - 1]?.group !== results[i].group && (
                      <div className="eyebrow">{results[i].group}</div>
                    )}
                    {tool}
                  </div>
                ))}
            </>
          )}
        </div>
        <div className={css.footer}>
          <span>↑ ↓ Navigate</span>
          <span>↵ Open</span>
          <span>Esc Close</span>
        </div>
      </dialog>
      <nav className={css.related} aria-label="Related tools">
        {current?.related.map((url) => (
          <Link key={url} href={url}>
            {all.find((t) => t.href === url)?.name}
          </Link>
        ))}
      </nav>
    </>
  );
}
