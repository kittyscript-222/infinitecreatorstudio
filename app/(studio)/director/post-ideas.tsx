"use client";
import { useRef, useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Clapperboard, LayoutGrid, RotateCw, Sparkles } from "lucide-react";
import { createDraft, checkDraftRequest } from "../create";
import { costs } from "@/lib/credits";
import { reportFailure } from "@/lib/failures";
import { paths } from "@/lib/ai/model";
import type { PostIdea } from "@/lib/post-ideas";
import css from "./director.module.css";

type Format = "carousel" | "reel";
type Job = { kind: Format; key: string };
export default function PostIdeas({
  ideas,
  workspace,
  user,
  account,
  ai,
  balance,
  offers,
}: {
  ideas: PostIdea[];
  workspace: string;
  user: string;
  account?: string;
  ai: boolean;
  balance: number;
  offers: { id: string; name: string }[];
}) {
  const router = useRouter();
  const query = useSearchParams();
  const [position, shift] = useState(0);
  const offset = position < ideas.length ? position : 0;
  const [preferAI, setPaid] = useState(true);
  const paid = preferAI && ai && balance >= costs.carousel;
  const [offer, choose] = useState<Record<string, string>>({});
  const [busy, wait] = useState("");
  const [message, say] = useState("");
  const [pending, remember] = useState<Job | null>();
  const working = useRef(false);
  const slot = ["director-request", workspace, user, account ?? "all"].join(
    ":",
  );
  useEffect(() => {
    try {
      const job = JSON.parse(sessionStorage.getItem(slot) ?? "null");
      if (
        job &&
        (job.kind === "carousel" || job.kind === "reel") &&
        typeof job.key === "string"
      ) {
        remember(job);
        return;
      }
    } catch (e) {
      reportFailure("shelf.read", e);
    }
    remember(null);
  }, [slot]);
  function store(job: Job | null) {
    remember(job);
    try {
      if (job) sessionStorage.setItem(slot, JSON.stringify(job));
      else sessionStorage.removeItem(slot);
    } catch (e) {
      reportFailure("shelf.write", e);
    }
  }
  const [opening, setOpening] = useState("");
  function open(job: Job, id: string) {
    setOpening(paths[job.kind] + "/" + id);
    router.push(paths[job.kind] + "/" + id);
    store(null);
  }
  async function recover(job: Job) {
    if (working.current) return;
    working.current = true;
    wait("check");
    say("");
    try {
      const status = await checkDraftRequest(workspace, job.key, job.kind);
      if (status.state === "done") {
        open(job, status.result);
        return;
      }
      if (status.state === "unknown" || status.state === "pending") {
        say(
          "Check again shortly. You can also look for the draft in My content.",
        );
      } else {
        store(null);
        say(
          status.state === "failed"
            ? "This draft didn’t finish. You can try again."
            : "This draft is no longer available.",
        );
      }
    } catch (e) {
      reportFailure("shelf.status", e);
      say("Unable to check the draft. Try again when connected.");
    } finally {
      working.current = false;
      wait("");
    }
  }
  async function build(
    idea: PostIdea,
    kind: Format,
    tag: string,
    offerId?: string,
  ) {
    if (working.current || pending !== null) return;
    working.current = true;
    wait(tag);
    say("");
    try {
      const job = { kind, key: crypto.randomUUID() };
      store(job);
      const reply = await createDraft(workspace, {
        ...job,
        account,
        topic: idea.topic,
        sourceId: idea.sourceId,
        starterId: idea.starterId,
        platform: idea.platform,
        mode: idea.mode,
        intent: idea.intent,
        offerId,
        ai: paid,
        count: idea.starterId ? 6 : 8,
      });
      if ("result" in reply) {
        open(job, reply.result);
        return;
      }
      if (!reply.pending) store(null);
      say(reply.error);
    } catch (e) {
      reportFailure("draft.create", e);
      say("Connection interrupted. Check the draft before trying again.");
    } finally {
      working.current = false;
      wait("");
    }
  }
  const disabled = !!busy || pending !== null || !!opening;
  const visible = ideas.slice(offset, offset + 3);
  return (
    <div id="lab" className={css.ideas}>
      <div className={css.toolbar}>
        <h2>Pick a post idea</h2>
        <button
          className="secondary small"
          disabled={disabled}
          onClick={() => {
            shift(offset + 3 >= ideas.length ? 0 : offset + 3);
            say("");
          }}
        >
          <RotateCw size={15} aria-hidden />{" "}
          {offset + 3 >= ideas.length ? "Back to first ideas" : "More ideas"}
        </button>
      </div>
      <div className={css.cost}>
        {ai && balance >= costs.carousel ? (
          <label className="check">
            <input
              type="checkbox"
              checked={paid}
              disabled={disabled}
              onChange={(e) => setPaid(e.target.checked)}
            />{" "}
            Write with Claude · {costs.carousel} credits per draft
          </label>
        ) : null}
        <span>
          {paid
            ? "Includes all three hooks."
            : "Free template · No credits used."}{" "}
          {ai && balance < costs.carousel
            ? "Claude needs " + costs.carousel + " credits."
            : ""}
        </span>
      </div>
      {pending && !busy && (
        <div className={css.recovery}>
          A draft may already be in progress.
          <button className="small" onClick={() => recover(pending)}>
            Check draft
          </button>
          <Link href="/content">My content</Link>
          <button
            className="small secondary"
            onClick={() => {
              store(null);
              say("");
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      {opening && (
        <p role="status">
          Draft ready. <Link href={opening}>Open draft →</Link>
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      <div className={css.cards} aria-live="polite">
        {visible.map((idea) => {
          const key =
            idea.sourceId ?? idea.post ?? idea.starterId ?? idea.topic;
          const offerId =
            offer[key] ?? offers.find((x) => x.id === idea.offerId)?.id;
          const sell = idea.intent === "Sell";
          return (
            <article className={css.idea} key={key}>
              <div className={css.origin}>
                <span>{idea.origin}</span>
                {idea.platform}
              </div>
              <h3>{idea.title}</h3>
              <p>{idea.detail}</p>
              {idea.post &&
                (query.get("post") === idea.post ? (
                  <a href="#results">Review post outcomes →</a>
                ) : (
                  <Link href={"/director?post=" + idea.post + "#results"}>
                    Review post outcomes →
                  </Link>
                ))}
              <div className={css.create}>
                {sell &&
                  (offers.length ? (
                    <label>
                      Promote an offer
                      <select
                        disabled={disabled}
                        value={offerId ?? ""}
                        onChange={(e) =>
                          choose({ ...offer, [key]: e.target.value })
                        }
                      >
                        <option value="">Choose an offer</option>
                        {offers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <Link href="/offers">
                      Add an offer for this sales post →
                    </Link>
                  ))}
                {(["carousel", "reel"] as const).map((kind) => {
                  const Icon = kind === "carousel" ? LayoutGrid : Clapperboard;
                  const tag = key + kind;
                  return (
                    <button
                      key={kind}
                      className={
                        kind === "carousel" ? "small" : "secondary small"
                      }
                      disabled={disabled || (sell && !offerId)}
                      onClick={() => build(idea, kind, tag, offerId)}
                    >
                      <Icon size={17} aria-hidden />
                      {busy === tag
                        ? "Creating draft…"
                        : kind === "carousel"
                          ? "Create carousel"
                          : "Write reel script"}
                      {paid && <small>· {costs[kind]} cr</small>}
                    </button>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
      <div className={css.more}>
        <Sparkles size={17} aria-hidden />{" "}
        <span>
          Want more ideas for your niche?{" "}
          <Link href="/trends">Explore Trend Radar</Link> or{" "}
          <Link href="/ideas">open Idea Bank</Link>.
        </span>
      </div>
    </div>
  );
}
