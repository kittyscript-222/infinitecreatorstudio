"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

const feedback = {
  subscribed:
    "Meta accepted the subscription. Choose Refresh deliveries after a new message or comment arrives.",
  both: "Meta lists this app for both messages and comments.",
  missing:
    "Meta lists neither messages nor comments for this app. Choose Subscribe inbox to request both.",
  dm: "Only messages are subscribed. Choose Subscribe inbox to add comments.",
  comment:
    "Only comments are subscribed. Choose Subscribe inbox to add messages.",
  unknown:
    "Meta did not confirm which fields are subscribed. Check the app’s permissions in Meta.",
  failed:
    "Meta did not confirm this subscription. Review message and comment permissions before retrying.",
  expired: "Access is unavailable. Check the account connection above.",
  limit: "Too many requests for this account. Wait ten minutes and try again.",
};
export type InboxResult = keyof typeof feedback;

function Receipt({ label, at }: { label: string; at?: Date | null }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--paper)] p-4">
      <dt className="eyebrow mb-2">{label}</dt>
      <dd>
        {at ? (
          <time className="blue" dateTime={at.toISOString()}>
            {at.toISOString().slice(0, 19).replace("T", " ")} UTC
          </time>
        ) : (
          "No live delivery yet"
        )}
      </dd>
    </div>
  );
}

export default function InboxDelivery({
  handle,
  dm,
  comment,
  expired,
  action,
}: {
  handle: string;
  dm?: Date | null;
  comment?: Date | null;
  expired: boolean;
  action: (form: FormData) => Promise<InboxResult>;
}) {
  const [result, submit, pending] = useActionState(
    async (_prev: InboxResult | null, form: FormData) => action(form),
    null,
  );
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  return (
    <section aria-label={"Live inbox for @" + handle}>
      <div className="row">
        <h3>Live inbox</h3>
        <button
          className="small secondary"
          type="button"
          disabled={refreshing || pending}
          onClick={() => refresh(() => router.refresh())}
        >
          <RefreshCw size={15} aria-hidden />
          {refreshing ? "Refreshing…" : "Refresh deliveries"}
        </button>
      </div>
      <p className="hint">
        Last live delivery to @{handle} for each channel. Imported history and
        practice conversations are excluded.
      </p>
      <dl className="pair" aria-live="polite">
        <Receipt label="Direct messages" at={dm} />
        <Receipt label="Comments" at={comment} />
      </dl>
      {!expired && (
        <form action={submit}>
          <div>
            Subscribe to receive new DM and comment text in this workspace.
            Owners and admins can review it.
          </div>
          <div className="actions-inline">
            <button
              name="operation"
              value="check"
              className="secondary"
              disabled={pending}
            >
              Check subscription
            </button>
            <button name="operation" value="subscribe" disabled={pending}>
              Subscribe inbox
            </button>
          </div>
          <div role="status" className="hint">
            {pending
              ? "Contacting Meta…"
              : result
                ? feedback[result]
                : "Checking a subscription leaves your Meta settings unchanged."}
          </div>
        </form>
      )}
      {!expired && (!dm || !comment) && (
        <details className="hint">
          <summary>How to test live delivery</summary>
          <p>
            After subscribing, use a different eligible Instagram account to
            send a new text DM and comment on a post by @{handle}. Choose
            Refresh deliveries here. Avoid importing history during the test
            because Studio stores each message only once.
          </p>
        </details>
      )}
    </section>
  );
}
