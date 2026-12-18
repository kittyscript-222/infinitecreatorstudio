"use client";
import { useState, type ReactNode } from "react";
import { updateDirector } from "./save";
import { reportFailure } from "@/lib/failures";
export function Edit({
  workspace,
  account,
  section,
  revision,
  children,
  label,
}: {
  workspace: string;
  account: string;
  section: string;
  revision: number;
  children: ReactNode;
  label?: string;
}) {
  const [message, tell] = useState("");
  const [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const data = new FormData(
          form,
          (e.nativeEvent as SubmitEvent).submitter,
        );
        if (data.has("remove") && !window.confirm("Remove this saved entry?"))
          return;
        wait(true);
        tell("");
        try {
          const result = await updateDirector(workspace, account, data);
          tell(result);
          if (result === "Saved" && section === "brain") {
            const restart = form.elements.namedItem("restart");
            if (restart instanceof HTMLInputElement) restart.checked = false;
          }
          if (result === "Saved" && section === "watch") form.reset();
        } catch (error) {
          reportFailure("director.save", error);
          tell("Connection interrupted. Reload to confirm the save.");
        } finally {
          wait(false);
        }
      }}
    >
      <input type="hidden" name="section" value={section} />
      <input type="hidden" name="revision" value={revision} />
      <fieldset
        className="fields"
        disabled={busy}
        style={{ minWidth: 0, padding: 0, border: 0 }}
      >
        {children}
        {label && <button>{busy ? "Saving…" : label}</button>}
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
