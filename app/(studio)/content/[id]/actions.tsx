"use client";
import { useActionState, useRef } from "react";
export default function Actions({
  act,
  stage,
  manager,
  editable,
  queue = false,
  archived,
}: {
  act: (previous: string, form: FormData) => Promise<string>;
  stage: string;
  manager: boolean;
  editable: boolean;
  queue?: boolean;
  archived: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [error, submit, busy] = useActionState(
    async (previous: string, data: FormData) => {
      const result = await act(previous, data);
      // The sequence key remounts this form after a successful review.
      // Recover if client navigation kept the old version mounted.
      if (!result && form.current) window.location.reload();
      return result;
    },
    "",
  );
  return (
    <form ref={form} className="panel fields" action={submit}>
      <h2>{archived ? "Archived item" : "Team review"}</h2>
      {archived ? (
        <p>Owners and admins can restore this item as an unscheduled draft.</p>
      ) : (
        <>
          <label>
            Feedback
            <textarea
              name="note"
              maxLength={1200}
              rows={3}
              placeholder="Add context or suggest a specific edit"
            />
          </label>
          {editable && (
            <p className="hint">
              Approval applies to this version only. Saving edits clears
              approval and the planned time. Posting is manual.
            </p>
          )}
        </>
      )}
      <fieldset disabled={busy} className="actions-inline">
        {archived ? (
          manager && (
            <button name="action" value="restore">
              Restore draft
            </button>
          )
        ) : (
          <>
            {editable && ["draft", "changes"].includes(stage) && (
              <button name="action" value="submit">
                Submit for review
              </button>
            )}
            {manager && stage === "review" && (
              <>
                <button name="action" value="approve">
                  Approve version
                </button>
                <button className="secondary" name="action" value="changes">
                  Request changes
                </button>
              </>
            )}
            {manager && stage === "approved" && (
              <button className="secondary" name="action" value="reopen">
                Reopen draft
              </button>
            )}
            <button className="secondary" name="action" value="comment">
              Add comment
            </button>
          </>
        )}
      </fieldset>
      {!queue && !archived && (
        <div className="actions-inline">
          <button
            className="secondary small"
            disabled={busy}
            name="action"
            value="duplicate"
          >
            Duplicate
          </button>
          {(manager || stage === "draft") && (
            <button
              disabled={busy}
              className="secondary small"
              name="action"
              value="archive"
              onClick={(e) => {
                if (
                  !confirm(
                    "Archive this item and clear its review status and planned time?",
                  )
                )
                  e.preventDefault();
              }}
            >
              Archive
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
