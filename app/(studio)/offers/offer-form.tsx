"use client";
import { useState } from "react";
import { offerAction } from "../actions";
import { reportFailure, withReference } from "@/lib/failures";

export default function OfferForm({
  workspace,
  children,
}: {
  workspace: string;
  children: React.ReactNode;
}) {
  const [error, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      className="fields"
      method="post"
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(
          e.currentTarget,
          (e.nativeEvent as SubmitEvent).submitter,
        );
        wait(true);
        set("");
        try {
          const message = await offerAction(workspace, data);
          if (message) set(message);
        } catch (failure) {
          set(
            withReference(
              "Couldn’t confirm this change. Check Offers in another tab before submitting again.",
              reportFailure("offers.submit", failure),
            ),
          );
        } finally {
          wait(false);
        }
      }}
    >
      <fieldset disabled={busy} className="fields min-w-0">
        {children}
      </fieldset>
      {busy && <span role="status">Saving offer…</span>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
