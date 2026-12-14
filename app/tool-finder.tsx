"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, X, ArrowUpRight, Compass } from "lucide-react";
import { studioMap, findTools } from "./studio-map";
import css from "./finder.module.css";

export default function ToolFinder({
  member,
  active,
}: {
  member: boolean;
  active: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, set] = useState("");
  const [visible, display] = useState(false);
  const path = usePathname();
  const all = studioMap(member);
  const current =
    all.find((t) => t.href === path) ?? all.find((t) => t.href === active);
  const results = findTools(all, query);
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
  return (
    <>
      <button
        className={"secondary " + css.trigger}
        onClick={open}
        type="button"
        aria-label="Find a tool"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+k Meta+k"
      >
        <Search size={16} />
        Find a tool <kbd>⌘ / Ctrl K</kbd>
      </button>
      <dialog
        ref={dialog}
        className={"studio-dialog " + css.finder}
        aria-label="Find a tool"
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
            placeholder="Search tools and tasks"
            aria-label="Search studio tools"
            value={query}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                query.trim()
              )
                dialog.current?.querySelector<HTMLAnchorElement>("a")?.click();
            }}
          />
          <button
            className="secondary small"
            onClick={() => dialog.current?.close()}
            aria-label="Close tool finder"
          >
            <X size={18} />
          </button>
        </div>
        <div className={css.results} key={query}>
          {visible && (
            <>
              {!query && current && (
                <div className={css.here}>
                  <span className="eyebrow blue">
                    <Compass size={15} /> {current.name}
                  </span>
                  <p>{current.description}</p>
                </div>
              )}
              <span className="sr-only" role="status">
                {results.length} tools
              </span>
              {!results.length && (
                <div className={css.here}>
                  No tools match. Try “slides”, “video” or “calendar”.
                </div>
              )}
              {results.map((t, i) => (
                <div key={t.href}>
                  {results[i - 1]?.group !== t.group && (
                    <div className="eyebrow">{t.group}</div>
                  )}
                  <Link
                    href={t.href}
                    prefetch={false}
                    onClick={() => dialog.current?.close()}
                  >
                    <div>
                      <strong>{t.name}</strong>
                      <span>{t.description}</span>
                    </div>
                    <ArrowUpRight size={17} />
                  </Link>
                </div>
              ))}
            </>
          )}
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
