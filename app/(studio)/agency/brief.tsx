"use client";
import { useActionState } from "react";
import { platform } from "@/lib/ai/model";
export default function Brief({
  profiles,
  create,
}: {
  profiles: { id: string; handle: string }[];
  create: (state: string, data: FormData) => Promise<string>;
}) {
  const [error, submit, pending] = useActionState(create, "");
  return (
    <details className="panel">
      <summary>New client campaign · brief to weekly plan</summary>
      <form action={submit} className="fields mt-4">
        <p>
          Turn a client brief into a private campaign. Review it before creating
          shared drafts. Planning uses no AI credits.
        </p>
        <div className="pair">
          <label>
            Client profile
            <select required name="profile" defaultValue="">
              <option value="" disabled>
                Choose a client
              </option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  @{p.handle}
                </option>
              ))}
            </select>
          </label>
          <label>
            Channel
            <select name="channel">
              {platform.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Campaign topic
          <input
            required
            name="topic"
            minLength={2}
            maxLength={100}
            placeholder="First week with a new puppy"
          />
        </label>
        <label>
          Audience and desired outcome
          <input
            required
            name="goal"
            maxLength={160}
            placeholder="Help new owners build a consistent morning routine"
          />
        </label>
        <label>
          Client notes, examples and objections
          <textarea
            name="notes"
            rows={4}
            required
            maxLength={3000}
            placeholder="Use the client’s words. Add one example per line."
          />
        </label>
        <div className="pair">
          <label>
            First draft date
            <input
              required
              type="date"
              name="start"
              min="2000-01-01"
              max="2099-12-24"
            />
          </label>
          <label>
            Briefs this week
            <select name="count" defaultValue="3">
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>
        {error && <p role="alert">{error}</p>}
        <button disabled={pending}>
          {pending ? "Saving campaign…" : "Build campaign briefs"}
        </button>
      </form>
    </details>
  );
}
