"use client";
import { useActionState } from "react";
export default function Actions({
  act,
  stage,
  manager,
  editable,
  archived,
}: {
  act: (previous: string, form: FormData) => Promise<string>;
  stage: string;
  manager: boolean;
  editable: boolean;
  archived: boolean;
}) {
  const [error, submit, busy] = useActionState(act, "");
  return (
    <form className="panel fields" action={submit}>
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
      {!archived && (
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
