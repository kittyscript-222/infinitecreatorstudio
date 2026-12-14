"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { Plus, Sparkles, X, ArrowUpRight } from "lucide-react";

import { createDraft } from "./(studio)/create";
import { costs } from "@/lib/credits";

const choices = [
  ["Create my week", "/week", "Plan a campaign from a topic or transcript"],
  ["Capture a voice note", "/week#capture", "Record locally or import notes"],
  ["Upload footage", "/reels", "Build a cut from up to ten clips"],
  ["Write a reel", "/reels#script", "Draft, rehearse and edit a script"],
  [
    "Speak a carousel",
    "/carousels#voice",
    "Dictate your ideas and review the slides",
  ],
  ["Design a carousel", "/carousels", "Write and export a slide deck"],
  [
    "Start with an idea",
    "/ideas?compose=1",
    "Outline a post or develop an angle",
  ],
  ["Repurpose content", "/content", "Open a draft and export seven layouts"],
  ["Research trends", "/trends", "Find a starting point for your audience"],
];
const guidance: Record<string, string> = {
  "/overview":
    "Start with pending reviews. Then turn a question your audience asks into a post.",
  "/agents":
    "Review the latest incoming message, check the offer and test the keyword before approving a reply.",
  "/planner":
    "Look for an empty day and choose an approved post with a different goal from the previous day.",
  "/performance":
    "Compare posts of the same format and platform. Try changing just the hook next time.",
  "/reels":
    "Lead with the strongest moment. In Quick cut, try Highlights and compare with Undo.",
  "/carousels":
    "Use the first slide for one promise. Keep each following slide focused on a single step.",
  "/week":
    "Start with a strong opening from Performance. Use the same topic for a checklist and a story.",
  "/review":
    "Check the wording, offer and visuals before approval. Scheduling is a separate step.",
};
export default function StudioTools({
  mode,
  workspace,
  account,
  active,
  ai,
  advice,
}: {
  mode: "create" | "assist" | "mobile";
  workspace: string;
  account?: string;
  active: string;
  ai?: boolean;
  advice?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, wait] = useState(false),
    [message, say] = useState(""),
    [result, show] = useState("");
  const [pending, keep] = useState<{ key: string; topic: string }>();

  const assist = mode === "assist";
  const Icon = assist ? Sparkles : Plus;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={mode === "create" ? "studio-new" : "secondary small"}
        onClick={() => ref.current?.showModal()}
      >
        <Icon size={18} />
        {assist ? "Assistant" : "Create"}
      </button>
      <dialog
        ref={ref}
        className="studio-dialog"
        aria-label={assist ? "Studio assistant" : "Create content"}
      >
        <div className="row">
          <h2>{assist ? "Studio assistant" : "What are you making?"}</h2>
          <button
            className="secondary small"
            aria-label="Close dialog"
            onClick={() => ref.current?.close()}
          >
            <X size={16} />
          </button>
        </div>
        {assist ? (
          <div className="fields">
            <p>
              {guidance[active] ||
                advice ||
                "Choose a specific audience, one goal and one next step for your content."}
            </p>
            <form
              className="fields"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const request = pending ?? {
                  key: crypto.randomUUID(),
                  topic: String(
                    new FormData(e.currentTarget).get("topic"),
                  ).trim(),
                };
                if (request.topic.length < 2) {
                  say("Add a topic first.");
                  return;
                }
                keep(request);
                wait(true);
                say("");
                show("");
                try {
                  const reply = await createDraft(workspace, {
                    ...request,
                    account,
                    kind: "idea",
                    mode: "Teach",
                    intent: "Grow",
                    platform: "Instagram",
                    count: 7,
                    ai: !!ai,
                    topic:
                      request.topic +
                      "\nContext: " +
                      (guidance[active] || advice || "Plan the next post."),
                  });
                  if ("error" in reply) {
                    say(reply.error);
                    if (!reply.pending) keep(undefined);
                  } else {
                    show(reply.result);
                    keep(undefined);
                  }
                } catch {
                  say(
                    "Connection interrupted. Retry to check the original request.",
                  );
                } finally {
                  wait(false);
                }
              }}
            >
              <label>
                What would you like to write about?
                <textarea
                  name="topic"
                  required
                  readOnly={!!pending}
                  maxLength={1200}
                  rows={4}
                />
              </label>
              <p className="hint">
                {ai
                  ? "Claude receives your topic, this tool’s guidance and workspace brand context. Private messages and footage are excluded."
                  : "Use the free workspace template."}{" "}
                Creates a new idea for review.
              </p>
              <button disabled={busy}>
                {pending
                  ? "Retry idea"
                  : ai
                    ? "Draft with Claude · " + costs.idea + " credits"
                    : "Draft an idea · Free"}
              </button>
            </form>
            {message && <span role="status">{message}</span>}
            {result && (
              <Link className="blue" href={"/content/" + result}>
                Review new idea →
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {choices.map(([name, href, hint]) => (
              <Link
                key={name}
                className="panel"
                onClick={() => {
                  ref.current?.close();
                }}
                href={href}
              >
                <strong>
                  {name} <ArrowUpRight className="inline blue" size={15} />
                </strong>
                <div className="hint">{hint}</div>
              </Link>
            ))}
          </div>
        )}
      </dialog>
    </>
  );
}
