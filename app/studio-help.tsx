"use client";
import { FeedbackCenter } from "./feedback-center";
import type { Area } from "@/lib/feedback";
import { firstHook } from "@/lib/strategy";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowRight, BookOpen, ChevronDown, Search, X } from "lucide-react";
import { topics } from "./help-topics";

const dismissed = new Set<string>();
const guide = [
  [
    "Welcome to your studio",
    "Pick a suggestion on Today or find an example in Discover. You can create and export it without connecting Instagram. Use My studio to pick the right workspace and profile before you begin.",
  ],
  [
    "Make it sound like you",
    "Open Brand kit, then Train your voice. Add a few posts you wrote and describe who you want to reach. You can do this later and start with a free template now.",
  ],
  [
    "Make your first draft",
    "Choose Create, speak or type one idea and pick a format. Start with a free draft, or upload footage for a quick cut. You can change the result in the editor.",
  ],
  [
    "Review before you share",
    "Save your draft and open Review & history for feedback. In Publish, plan a date and export your post. Use Grow for conversations and Analytics to see which posts worked. Reopen this guide anytime with the question mark.",
  ],
] as const;
const starts = [
  ["Plan my week", "/week"],
  ["Edit a video", "/reels"],
  ["Make a carousel", "/carousels"],
  ["Train my voice", "/onboarding"],
];
export default function StudioHelp({
  userId,
  workspace,
  member = false,
}: {
  userId?: string;
  workspace?: string;
  member?: boolean;
}) {
  const path = usePathname();
  const [inCenter, setCenter] = useState(false);
  const [signal, rate] = useState<{ area: Area; rating: 1 | -1 }>();
  useEffect(() => {
    if (!workspace || !userId) return;
    function open(e: Event) {
      rate((e as CustomEvent).detail);
      setStep(null);
      show(true);
    }
    window.addEventListener("studio-rating", open);
    return () => window.removeEventListener("studio-rating", open);
  }, [userId, workspace]);
  const [opened, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState<number | null>(null);
  const [topic, setTopic] = useState("");
  const [query, search] = useState("");
  const key = "ics:welcome:v1:" + userId;
  useEffect(() => {
    if (!userId || path !== "/overview" || dismissed.has(key)) return;
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      /* Still offer the guide when storage is blocked. */
    }
    setStep(0);
    show(true);
  }, [key, userId, path]);
  useEffect(() => {
    if (!opened) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    title.current?.focus();
  }, [step, opened]);
  function remember() {
    if (!userId) return;
    dismissed.add(key);
    try {
      localStorage.setItem(key, "seen");
    } catch {
      /* Help remains usable without storage. */
    }
  }
  function close() {
    if (step !== null) remember();
    dialog.current?.close();
    show(false);
    setCenter(false);
    rate(undefined);
    setStep(null);
    search("");
    setTopic("");
  }
  const route =
    path === "/settings/brand"
      ? "/onboarding"
      : path.startsWith("/teleprompter/")
        ? "/prompter"
        : path;
  const relevant = (url: string) =>
    route === url ||
    route.startsWith(url + "/") ||
    (route === "/editor" && url === "/reels");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = topics.filter(([url, group, name, copy]) => {
    const text = [url, group, name, copy].join(" ").toLowerCase();
    return terms.every((t) => text.includes(t));
  });
  const groups = [
    ...new Set(
      matches.map(([url, group]) => (relevant(url) ? "On this page" : group)),
    ),
  ].sort((a, b) => Number(b === "On this page") - Number(a === "On this page"));
  const last = step === guide.length - 1;
  return (
    <>
      <button
        type="button"
        className="help-launch"
        aria-label="Open help"
        aria-haspopup="dialog"
        title="Help and getting started"
        onClick={() => show(true)}
      >
        ?
      </button>
      {opened && (
        <dialog
          className="help-sheet"
          aria-labelledby="help-heading"
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
        >
          <div className="help-top">
            <span className="eyebrow blue">
              <BookOpen size={17} />
              {step === null ? "Studio help" : "Getting started"}
            </span>
            <button
              type="button"
              className="secondary"
              aria-label="Close help"
              onClick={close}
            >
              <X size={18} />
            </button>
          </div>
          <h2 tabIndex={-1} ref={title} id="help-heading">
            {step === null
              ? signal
                ? "Content feedback"
                : "How can we help?"
              : guide[step][0]}
          </h2>
          {step !== null ? (
            <>
              <div className="help-progress" aria-hidden>
                {guide.map(([name], i) => (
                  <span key={name} data-active={i <= step} />
                ))}
              </div>
              <div className="eyebrow" aria-live="polite">
                Step {step + 1} of {guide.length}
              </div>
              <p>{guide[step][1]}</p>
              {step === 0 && (
                <div className="fields">
                  <label>
                    What do you teach or sell?
                    <input
                      maxLength={100}
                      placeholder="e.g. planning a first workshop"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                    />
                  </label>
                  {firstHook(topic) && (
                    <>
                      <div className="inset">
                        <strong>Your first opening</strong>
                        <p>{firstHook(topic)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          window.dispatchEvent(
                            new CustomEvent("studio-create", {
                              detail: {
                                title: firstHook(topic),
                                format: "Carousel",
                              },
                            }),
                          );
                        }}
                      >
                        Use this opening →
                      </button>
                    </>
                  )}
                  <Link
                    className="blue"
                    href="/reels#quick-cut"
                    onClick={close}
                  >
                    Start with a recording →
                  </Link>
                </div>
              )}
              {last && (
                <div className="help-starts">
                  {starts.map(([label, url]) => (
                    <Link key={url} href={url} onClick={close}>
                      {label}
                      <ArrowRight size={16} />
                    </Link>
                  ))}
                </div>
              )}
              <div className="help-row">
                <button className="secondary" onClick={close}>
                  {last ? "Finish" : "Skip guide"}
                </button>
                {step > 0 && (
                  <button
                    className="secondary"
                    onClick={() => setStep(step - 1)}
                  >
                    Back
                  </button>
                )}
                {!last && (
                  <button onClick={() => setStep(step + 1)}>
                    Next <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {userId && workspace && !query && (
                <FeedbackCenter
                  onViewChange={setCenter}
                  user={userId}
                  workspace={workspace}
                  signal={signal}
                  path={path}
                  back={close}
                />
              )}
              {!signal && !inCenter && (
                <>
                  <label className="help-search">
                    <Search size={18} />
                    <input
                      type="search"
                      aria-label="Search help"
                      value={query}
                      placeholder="Try captions, credits or Instagram"
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                  {userId && (
                    <button
                      className="help-replay"
                      onClick={() => {
                        search("");
                        setTopic("");
                        setStep(0);
                      }}
                    >
                      Start the welcome guide <ArrowRight size={17} />
                    </button>
                  )}
                  <div className="help-list" key={query}>
                    {!matches.length && (
                      <p role="status">
                        No matching guides. Try a shorter phrase or clear the
                        search.
                      </p>
                    )}
                    {groups.map((section) => (
                      <section key={section}>
                        <h3 className="eyebrow">{section}</h3>
                        {matches
                          .filter(
                            ([url, group]) =>
                              (relevant(url) ? "On this page" : group) ===
                              section,
                          )
                          .map(([url, , name, copy]) => {
                            const login =
                              !userId &&
                              !["/editor", "/carousel", "/prompter"].includes(
                                url,
                              );
                            const restricted =
                              member &&
                              [
                                "/agents",
                                "/pipeline",
                                "/audience",
                                "/audience/campaigns",
                                "/store",
                                "/automations",
                                "/settings/instagram",
                              ].includes(url);
                            return (
                              <details key={name} open={matches.length === 1}>
                                <summary>
                                  {name}
                                  <ChevronDown size={16} />
                                </summary>
                                <p>{copy}</p>
                                {restricted ? (
                                  <small>
                                    Ask a workspace owner or admin for help with
                                    this tool.
                                  </small>
                                ) : (
                                  url !== route && (
                                    <Link
                                      onClick={close}
                                      className="blue"
                                      href={login ? "/login" : url}
                                    >
                                      {login
                                        ? "Sign in to the studio"
                                        : "Open tool"}{" "}
                                      →
                                    </Link>
                                  )
                                )}
                              </details>
                            );
                          })}
                      </section>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </dialog>
      )}
    </>
  );
}
