"use client";
import { Briefing } from "./briefing";
import { reportFailure } from "@/lib/failures";
import Link from "next/link";
import { useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";

import CustomerPicker from "./customer-picker";
import type { Choice } from "@/lib/customers";
import { createDraft, customerOptions } from "./(studio)/create";
import { costs } from "@/lib/credits";

const guidance: Record<string, string> = {
  "/overview":
    "Start with pending reviews. Then turn a question your audience asks into a post.",
  "/agents":
    "Review the latest incoming message, check the offer and test the keyword before approving a reply.",
  "/planner":
    "Look for an empty day and choose an approved post with a different goal from the previous day.",
  "/customers":
    "Use a phrase you hear often, then write one direct answer to the objection that comes up most.",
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
  workspace,
  userId,
  member,
  account,
  active,
  ai,
  advice,
}: {
  userId: string;
  member: boolean;
  workspace: string;
  account?: string;
  active: string;
  ai?: boolean;
  advice?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [format, choose] = useState<"idea" | "carousel" | "reel">("idea"),
    [useAI, enable] = useState(!!ai);
  const [busy, wait] = useState(false),
    [message, say] = useState(""),
    [result, show] = useState("");
  const [customers, setCustomers] = useState<Choice[]>([]);
  const [avatarId, target] = useState<string | null>();
  const [pending, keep] = useState<{
    kind: "idea" | "carousel" | "reel";
    ai: boolean;
    key: string;
    topic: string;
    avatarId?: string | null;
  }>();

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="secondary small"
        onClick={() => {
          const editor = document.getElementById("edit-assistant");
          if (editor) editor.click();
          else {
            ref.current?.showModal();
            void customerOptions(workspace)
              .then(setCustomers)
              .catch((failure: unknown) => {
                reportFailure("tools.profiles", failure);
                say(
                  "Couldn’t load customer profiles. Reopen the assistant to try again.",
                );
              });
          }
        }}
      >
        <Sparkles size={18} />
        Assistant
      </button>
      <dialog ref={ref} className="studio-dialog" aria-label="Studio assistant">
        <div className="row">
          <h2>Studio assistant</h2>
          <button
            className="secondary small"
            aria-label="Close dialog"
            onClick={() => ref.current?.close()}
          >
            <X size={16} />
          </button>
        </div>

        <div className="fields">
          <p>
            {guidance[active] ||
              advice ||
              "Choose a specific audience, one goal and one next step for your content."}
          </p>
          <Briefing
            userId={userId}
            key={JSON.stringify([userId, workspace, account])}
            workspace={workspace}
            account={account}
            member={member}
            prepare={
              pending
                ? undefined
                : (v, kind) => {
                    const f = field.current;
                    if (
                      !f ||
                      (f.value.trim() && !confirm("Replace the current topic?"))
                    )
                      return;
                    if (kind) choose(kind);
                    f.value = v.slice(0, 1200);
                    f.focus();
                    show("");
                    say("");
                  }
            }
          />
          <h3>Start a draft</h3>
          <form
            className="fields"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const request = pending ?? {
                key: crypto.randomUUID(),
                kind: format,
                ai: useAI,
                avatarId,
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

                  mode: "Teach",
                  intent: "Grow",
                  platform: "Instagram",
                  count: 7,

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
              } catch (failure) {
                reportFailure("tools.action", failure);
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
                ref={field}
                name="topic"
                required
                readOnly={!!pending}
                maxLength={1200}
                rows={4}
              />
            </label>
            <label>
              Format
              <select
                value={format}
                onChange={(e) => choose(e.target.value as typeof format)}
                disabled={!!pending}
              >
                <option value="idea">Idea</option>
                <option value="carousel">Carousel</option>
                <option value="reel">Reel script</option>
              </select>
            </label>
            {ai && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={useAI}
                  onChange={(e) => enable(e.target.checked)}
                  disabled={!!pending}
                />{" "}
                Write with Claude
              </label>
            )}
            {customers.length > 0 && (
              <CustomerPicker
                people={customers}
                onChange={target}
                value={avatarId}
                disabled={!!pending}
              />
            )}
            <p className="hint">
              {useAI
                ? "Claude receives your topic, this tool’s guidance, selected customer and brand context. Private messages and footage are excluded."
                : "Use the free workspace template."}{" "}
              Creates a new draft for review.
            </p>
            <button disabled={busy}>
              {pending
                ? "Retry draft"
                : useAI
                  ? "Draft with Claude · " + costs[format] + " credits"
                  : "Create draft · Free"}
            </button>
          </form>
          {message && <span role="status">{message}</span>}
          {result && (
            <Link className="blue" href={"/content/" + result}>
              Review new draft →
            </Link>
          )}
        </div>
      </dialog>
    </>
  );
}
