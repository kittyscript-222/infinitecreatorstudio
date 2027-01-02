"use client";
import { reportFailure } from "@/lib/failures";
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { experiments, focuses, type Focus } from "@/lib/follow-up";
import {
  Plus,
  Upload,
  ArrowRight,
  Link2,
  X,
  Clapperboard,
  GalleryHorizontal,
  Mail,
  RectangleVertical,
  Bookmark,
  Check,
} from "lucide-react";
import {
  destination,
  outputs,
  suggest,
  type Output,
  referenceSchema,
} from "@/lib/compose";
import {
  type RequestData,
  intents,
  platform,
  requestSchema,
} from "@/lib/ai/model";
import { costs } from "@/lib/credits";
import { creativeBrief } from "@/lib/creative-brief";
import { createDraft, launchOptions } from "./(studio)/create";
import CustomerPicker from "./customer-picker";
import VoiceNote from "./(studio)/voice-note";
import { queueFootage, footageError } from "./footage";
import css from "./launch.module.css";

const icons = {
  Carousel: GalleryHorizontal,
  Reel: Clapperboard,
  Story: RectangleVertical,
  Newsletter: Mail,
};
type Seed = {
  followUp?: { id: string; focus: Focus; reference?: string };
  title: string;
  id?: string;
  format?: Output;
  intent?: string;
  platform?: string;
  offerId?: string | null;
  avatarId?: string | null;
};
// A trigger can hydrate before the shared dialog on a cold navigation.
const listeners = new Set<() => void>();
let launchers = 0;
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function launcherChanged(delta: 1 | -1) {
  launchers += delta;
  listeners.forEach((notify) => notify());
}
export function CreateButton({
  className,
  seed,
  children,
}: {
  className?: string;
  seed?: Seed;
  children?: React.ReactNode;
}) {
  const ready = useSyncExternalStore(
    subscribe,
    () => launchers > 0,
    () => false,
  );
  return (
    <button
      type="button"
      disabled={!ready}
      className={className}
      aria-haspopup="dialog"
      onClick={() =>
        window.dispatchEvent(new CustomEvent("studio-create", { detail: seed }))
      }
    >
      {children ?? (
        <>
          <Plus size={18} />
          Create
        </>
      )}
    </button>
  );
}
type Props = {
  user: string;
  workspace: string;
  account?: string;
  handle?: string;
  ai: boolean;
  member: boolean;
  balance: number;
};
export function Launch(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, show] = useState(false);
  const [seed, start] = useState<Seed>();
  useEffect(() => {
    function launch(e: Event) {
      start((e as CustomEvent<Seed>).detail);
      show(true);
      dialog.current?.showModal();
    }
    window.addEventListener("studio-create", launch);
    launcherChanged(1);
    return () => {
      window.removeEventListener("studio-create", launch);
      launcherChanged(-1);
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Create content"
      className={"studio-dialog " + css.dialog}
      onCancel={(e) => {
        if (dialog.current?.querySelector("[aria-busy=true]"))
          e.preventDefault();
      }}
      onClose={() => show(false)}
    >
      {open && (
        <Composer
          {...props}
          seed={seed}
          close={() => dialog.current?.close()}
        />
      )}
    </dialog>
  );
}
function Composer({
  user,
  workspace,
  account,
  handle,
  member,
  ai,
  balance,
  seed,
  close,
}: Props & { seed?: Seed; close: () => void }) {
  const scope = [workspace, user, account].join(":");
  const slot =
    "ics:composer:" +
    scope +
    ":" +
    (seed?.followUp
      ? "follow-up:" + seed.followUp.id
      : !seed?.title && seed?.format
        ? "start-" + seed.format
        : !seed?.title && seed?.intent
          ? "goal-" + seed.intent
          : (seed?.id ?? seed?.title ?? "new")) +
    (seed?.avatarId ?? "");
  const [topic, write] = useState(seed?.title ?? ""),
    [source, select] = useState(seed?.id),
    [format, choose] = useState<Output | undefined>(seed?.format);
  const [focus, setFocus] = useState<Focus | "">(seed?.followUp?.focus ?? "");
  const [link, attach] = useState<string | undefined>(
      seed?.followUp?.reference,
    ),
    [ideas, browse] = useState(false);
  const [files, load] = useState<File[]>([]);
  const [goal, setGoal] = useState<RequestData["intent"]>(
      intents.find((i) => i === seed?.intent) ?? "Grow",
    ),
    [channel, setChannel] = useState<RequestData["platform"]>(
      platform.find((p) => p === seed?.platform) ?? "Instagram",
    );
  const [avatarId, target] = useState<Seed["avatarId"]>(seed?.avatarId);
  const [offer, setOffer] = useState(seed?.offerId ?? ""),
    [paid, pay] = useState(false),
    [count, slides] = useState(7);
  const [options, setOptions] =
    useState<Awaited<ReturnType<typeof launchOptions>>>();
  const [busy, wait] = useState(false),
    [error, say] = useState(""),
    [pending, keep] = useState<RequestData>(),
    [result, done] = useState("");
  const upload = useRef<HTMLInputElement>(null),
    go = useRef<HTMLAnchorElement>(null);
  const [restored, markRestored] = useState(false);
  const availableOffer = options?.offers.some((o) => o.id === offer)
    ? offer
    : "";
  const recommended = suggest(topic),
    output =
      format ??
      (member && recommended === "Newsletter" ? "Carousel" : recommended);
  const kind =
    output === "Reel" ? "reel" : output === "Newsletter" ? "idea" : "carousel";
  useEffect(() => {
    let live = true;
    launchOptions(workspace, account)
      .then((data) => {
        if (live) setOptions(data);
      })
      .catch((failure: unknown) => {
        reportFailure("launch.load", failure);
        if (live)
          say(
            "Couldn’t load your saved ideas. Check your account and reopen Create.",
          );
      });
    try {
      const saved = JSON.parse(sessionStorage.getItem(slot) ?? "null");
      if (saved) {
        const r = requestSchema.safeParse(saved.pending);
        if (r.success) {
          keep(r.data);
          pay(r.data.ai);
        }
        if (saved.focus === "" || focuses.includes(saved.focus))
          setFocus(saved.focus);
        if (intents.includes(saved.goal)) setGoal(saved.goal);
        if (platform.includes(saved.channel)) setChannel(saved.channel);
        if ([6, 7, 8, 9, 10].includes(saved.count)) slides(saved.count);
        if (saved.avatarId === null || typeof saved.avatarId === "string")
          target(saved.avatarId);
        if (typeof saved.offer === "string") setOffer(saved.offer);
        if (typeof saved.topic === "string") write(saved.topic);
        if (
          outputs.includes(saved.format) &&
          (!member || saved.format !== "Newsletter")
        )
          choose(saved.format);
        attach(typeof saved.link === "string" ? saved.link : undefined);
        if (typeof saved.id === "string") select(saved.id);
      }
    } catch {
      /* Storage is optional. */
    }
    markRestored(true);
    return () => {
      live = false;
    };
  }, [workspace, account, slot, member]);
  useEffect(() => {
    if (result) go.current?.click();
  }, [result]);
  const store = useCallback(
    (data: unknown) => {
      try {
        if (data) sessionStorage.setItem(slot, JSON.stringify(data));
        else sessionStorage.removeItem(slot);
      } catch {
        /* Private browsing */
      }
    },
    [slot],
  );
  useEffect(() => {
    if (restored && !result)
      store(
        topic || link
          ? {
              topic,
              format,
              focus,
              link,
              id: source,
              pending,
              goal,
              channel,
              count,
              offer,
              avatarId,
            }
          : null,
      );
  }, [
    restored,
    topic,
    format,
    focus,
    link,
    source,
    pending,
    result,
    store,
    goal,
    channel,
    count,
    offer,
    avatarId,
  ]);
  const readerId =
    avatarId === undefined && goal === "Sell"
      ? options?.offers.find((o) => o.id === availableOffer)?.avatarId
      : avatarId;
  const brief =
    options && topic.trim().length > 1
      ? creativeBrief(
          topic,
          output,
          goal,
          options.readers.find((r) => r.id === readerId)?.answers ??
            options.defaultReader,
          goal === "Sell"
            ? options.offers.find((o) => o.id === availableOffer)?.name
            : undefined,
        )
      : null;
  function accept(list: File[]) {
    if (pending || busy || !list.length) return;
    const problem = footageError(list);
    if (problem) return say(problem);
    load(list);
    say("");
  }
  async function create() {
    if (busy) return;
    if (!pending && link && !referenceSchema.safeParse(link.trim()).success)
      return say("Use a public HTTPS link without login details.");
    if (/^https?:\/\/\S+$/i.test(topic.trim())) {
      attach(topic.trim());
      write("");
      say("Add the main point in your words. The link stays with your draft.");
      return;
    }
    if (topic.trim().length < 2)
      return say("Add your idea or choose a saved post.");
    const request: RequestData = pending ?? {
      key: crypto.randomUUID(),
      account,
      kind,
      story: output === "Story",
      topic: topic.trim(),
      sourceId: source,
      focus: !source && focus ? focus : undefined,
      reference: link?.trim() || undefined,
      intent: goal,
      platform: channel,
      mode: output === "Story" ? "Story" : "Teach",
      count,
      ai: paid,
      avatarId:
        avatarId === undefined && goal === "Sell"
          ? options?.offers.find((o) => o.id === availableOffer)?.avatarId
          : avatarId,
      offerId: goal === "Sell" ? availableOffer : undefined,
      spoken:
        !source &&
        !focus &&
        (topic.trim().split(/\s+/).length > 11 || topic.trim().length > 100),
    };
    wait(true);
    say("");
    keep(request);
    store({
      topic,
      format: output,
      focus,
      link,
      id: source,
      pending: request,
      goal,
      channel,
      count,
      offer,
      avatarId,
    });
    try {
      const response = await createDraft(workspace, request);
      if ("error" in response) {
        say(response.error);
        if (!response.pending) keep(undefined);
        return;
      }
      store(null);
      done(destination(output, response.result));
    } catch (failure) {
      reportFailure("launch.create", failure);
      say(
        "The connection dropped. Retry the same request to check the result.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="row">
        <span className="eyebrow blue">
          {handle ? "@" + handle : "Create"} ·{" "}
          {source && !account && !member
            ? "Source brand kit"
            : (options?.design ?? "Brand kit")}
        </span>
        <button
          className="secondary small"
          disabled={busy}
          aria-label="Close creator"
          onClick={close}
        >
          <X size={17} />
        </button>
      </div>
      <h2>What would you like to create?</h2>
      {pending && !busy && (
        <p role="status">
          Request awaiting confirmation ·{" "}
          {pending.ai ? costs[pending.kind] + " credits" : "Free"}. Retry checks
          the same request.
        </p>
      )}
      {result ? (
        <Link ref={go} className="button" href={result} onClick={close}>
          Open draft →
        </Link>
      ) : (
        <>
          <fieldset
            aria-busy={busy}
            disabled={busy || !!pending}
            className={css.group}
          >
            {seed?.followUp && !source && !files.length && (
              <div className={css.experiment}>
                <label>
                  Follow-up test
                  <select
                    value={focus}
                    onChange={(e) => setFocus(e.target.value as Focus | "")}
                  >
                    {focuses.map((key) => (
                      <option key={key} value={key}>
                        {key === "opening" ? "New opening" : "More " + key}
                        {seed.followUp?.focus === key ? " · Suggested" : ""}
                      </option>
                    ))}
                    <option value="">No test</option>
                  </select>
                </label>
                {focus && <p className="hint">{experiments[focus]}</p>}
              </div>
            )}
            <div
              className={css.input}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                if (e.dataTransfer.files.length) {
                  e.preventDefault();
                  accept(Array.from(e.dataTransfer.files));
                }
              }}
            >
              <textarea
                autoFocus
                aria-label="Your idea"
                maxLength={files.length ? 200 : 1800}
                rows={4}
                value={topic}
                onChange={(e) => {
                  write(e.target.value);
                  say("");
                }}
                placeholder={
                  files.length
                    ? "Optional editing brief"
                    : "Describe your idea, paste notes or drop video clips here…"
                }
              />
              {files.length > 0 && (
                <button onClick={() => load([])} className="secondary small">
                  {files.length} {files.length === 1 ? "clip" : "clips"} ·
                  Remove <X size={14} />
                </button>
              )}
              <div className={css.capture}>
                {!files.length && (
                  <VoiceNote brief value={topic} apply={write} />
                )}
                <input
                  ref={upload}
                  hidden
                  aria-label="Video files"
                  type="file"
                  accept="video/*"
                  multiple
                  onChange={(e) => {
                    accept(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
                <button
                  className="secondary"
                  onClick={() => upload.current?.click()}
                >
                  <Upload size={16} />
                  Upload footage
                </button>
                {!files.length && (
                  <>
                    <button
                      className="secondary"
                      aria-pressed={link !== undefined}
                      onClick={() =>
                        attach(link === undefined ? "" : undefined)
                      }
                    >
                      <Link2 size={16} />
                      Link
                    </button>
                    <button
                      className="secondary"
                      aria-pressed={ideas}
                      onClick={() => browse(!ideas)}
                    >
                      <Bookmark size={16} />
                      Saved ideas
                    </button>
                  </>
                )}
              </div>
            </div>
            {!files.length && (
              <>
                {link !== undefined && (
                  <label>
                    Reference link
                    <input
                      autoFocus
                      type="url"
                      placeholder="https://"
                      value={link}
                      maxLength={1500}
                      onChange={(e) => attach(e.target.value)}
                    />
                    <span className="hint">
                      Saved with the draft. Summarize the source above. Pages
                      aren’t fetched.
                    </span>
                  </label>
                )}
                {ideas &&
                  (options?.ideas.length ? (
                    <label>
                      Recent ideas
                      <select
                        value={source ?? ""}
                        onChange={(e) => {
                          const idea = options.ideas.find(
                            (i) => i.id === e.target.value,
                          );
                          if (idea) {
                            select(idea.id);
                            setGoal(idea.intent);
                            setChannel(idea.platform);
                            setOffer(idea.offerId ?? "");
                            target(idea.avatarId);
                            write(idea.title);
                          } else {
                            select(undefined);
                            target(undefined);
                          }
                        }}
                      >
                        <option value="">Choose an idea</option>
                        {options.ideas.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <Link href="/ideas" className="blue" onClick={close}>
                      Browse Idea Bank →
                    </Link>
                  ))}
                {source && (
                  <button
                    className="secondary small"
                    onClick={() => select(undefined)}
                  >
                    Using saved outline · Detach <X size={14} />
                  </button>
                )}
                <div className={css.formats}>
                  {outputs
                    .filter((v) => !member || v !== "Newsletter")
                    .map((v) => {
                      const Icon = icons[v];
                      return (
                        <button
                          key={v}
                          aria-pressed={v === output}
                          className="secondary"
                          onClick={() => choose(v)}
                        >
                          <Icon size={21} />
                          {v === "Reel" ? "Reel script" : v}
                        </button>
                      );
                    })}
                </div>
                <div className="hint">
                  {!format && topic ? "Suggested · " : ""}
                  {output === "Reel"
                    ? "Five script beats with a teleprompter"
                    : output === "Story"
                      ? "Edit your slides and export 9:16 story frames"
                      : output === "Newsletter"
                        ? "Create an outline, then review it as an email draft"
                        : count + " editable slides and a caption"}
                </div>
                <details>
                  <summary>
                    Customize · {goal}{" "}
                    {output !== "Newsletter" && " · " + channel}
                  </summary>
                  <div className={css.options}>
                    <label>
                      Goal
                      <select
                        value={goal}
                        onChange={(e) =>
                          setGoal(e.target.value as RequestData["intent"])
                        }
                      >
                        {intents.map((i) => (
                          <option key={i}>{i}</option>
                        ))}
                      </select>
                    </label>
                    {output !== "Newsletter" && (
                      <label>
                        Platform
                        <select
                          value={channel}
                          onChange={(e) =>
                            setChannel(
                              e.target.value as RequestData["platform"],
                            )
                          }
                        >
                          {platform.map((i) => (
                            <option key={i}>{i}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    {kind === "carousel" && (
                      <label>
                        Slides
                        <select
                          value={count}
                          onChange={(e) => slides(+e.target.value)}
                        >
                          {[6, 7, 8, 9, 10].map((i) => (
                            <option key={i}>{i}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </details>
                {goal === "Sell" &&
                  (options?.offers.length ? (
                    <label>
                      Offer
                      <select
                        value={availableOffer}
                        onChange={(e) => setOffer(e.target.value)}
                      >
                        <option value="">Select an offer</option>
                        {options.offers.map((o) => (
                          <option value={o.id} key={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <Link className="blue" href="/offers" onClick={close}>
                      View offers →
                    </Link>
                  ))}
                {options && (
                  <CustomerPicker
                    people={options.customers}
                    value={avatarId}
                    onChange={target}
                    disabled={busy || !!pending}
                    close={close}
                    defaultId={
                      goal === "Sell"
                        ? options.offers.find((o) => o.id === availableOffer)
                            ?.avatarId
                        : undefined
                    }
                  />
                )}
                {brief && (
                  <details className="inset">
                    <summary>Creative brief · {brief.objective}</summary>
                    <div className="fields">
                      {brief.reader && (
                        <p>
                          <strong>Reader</strong> · {brief.reader} ·{" "}
                          {brief.stage}
                        </p>
                      )}
                      {brief.tension && (
                        <p>
                          <strong>Address</strong> · {brief.tension}
                        </p>
                      )}
                      {brief.language && (
                        <p>
                          <strong>In their words</strong> · “{brief.language}”
                        </p>
                      )}
                      <p>
                        <strong>{brief.format}</strong> · {brief.structure}
                      </p>
                      <p>
                        {brief.evidence} {brief.close}
                      </p>
                      <small>
                        Change the reader or add a real example to your idea to
                        refine the brief.
                      </small>
                    </div>
                  </details>
                )}
                {ai && (
                  <label className={css.ai}>
                    <input
                      type="checkbox"
                      checked={paid}
                      onChange={(e) => pay(e.target.checked)}
                    />
                    Use Claude · {costs[kind]} credits · {balance} available
                  </label>
                )}
                {!paid && (
                  <div className="hint">
                    Free templates organize your notes. Add examples and details
                    for a more specific draft.
                  </div>
                )}
                {paid && (
                  <p className="hint">
                    Claude receives your brief, selected outline, customer
                    profile and brand context.
                  </p>
                )}
              </>
            )}
          </fieldset>
          {error && <p role="alert">{error}</p>}
          {files.length > 0 && topic.length > 200 ? (
            <p role="alert">
              Shorten the video brief by {topic.length - 200} characters to
              continue.
            </p>
          ) : files.length ? (
            <Link
              href="/reels#quick-cut"
              className="button"
              onClick={() => {
                queueFootage(scope, { action: "review", files, brief: topic });
                close();
              }}
            >
              Continue to Reel Studio <ArrowRight size={17} />
            </Link>
          ) : (
            <button
              className={css.submit}
              disabled={
                busy || (!pending && goal === "Sell" && !availableOffer)
              }
              onClick={create}
            >
              {busy
                ? "Creating…"
                : pending
                  ? "Retry request"
                  : paid
                    ? "Create draft · " + costs[kind] + " credits"
                    : "Create draft · Free"}
              <ArrowRight size={17} />
            </button>
          )}
          <div className={css.footer}>
            <span>
              <Check size={14} /> Review before sharing
            </span>
            <Link className="blue" href="/week" onClick={close}>
              Plan a week →
            </Link>
          </div>
        </>
      )}
    </>
  );
}
