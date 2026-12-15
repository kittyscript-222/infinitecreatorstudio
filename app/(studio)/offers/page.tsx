import { Keyword, KeywordList } from "./keyword";
import { workspacePage } from "@/lib/site-metadata";
import Link from "next/link";
import { customerProfiles } from "@/lib/db/customers";
import StudioEmpty from "@/app/studio-empty";
import { context } from "@/lib/context";
import Shell from "@/app/shell";
import { offerAction } from "../actions";
import type { offers } from "@/lib/db/schema";
export const metadata = workspacePage("Offers");
export default async function Offers() {
  const s = await context(),
    [items, people] = await Promise.all([
      s.offers(),
      customerProfiles(s.userId, s.id).list(),
    ]);
  function editor(o?: typeof offers.$inferSelect) {
    return (
      <form action={offerAction.bind(null, s.id)} className="fields">
        {o && (
          <p className="hint">
            Saving or archiving clears approvals and planned times for linked
            drafts.
          </p>
        )}
        {o && <input name="id" type="hidden" value={o.id} />}
        <label>
          Product or service
          <input name="name" required maxLength={100} defaultValue={o?.name} />
        </label>
        <label>
          Default customer
          <select name="avatarId" defaultValue={o?.avatarId ?? ""}>
            <option value="">Studio reader</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <div className="hint">
          New posts for this offer start here. You can change the reader on any
          post.{" "}
          <Link href="/customers" className="blue">
            Manage profiles →
          </Link>
        </div>
        <div className="pair">
          <label>
            Price
            <input
              name="price"
              type="number"
              min="0"
              max="9999999.99"
              step="0.01"
              required
              defaultValue={o ? (o.price / 100).toFixed(2) : ""}
            />
          </label>
          <label>
            Currency
            <select name="currency" defaultValue={o?.currency}>
              {["USD", "EUR", "GBP", "AUD", "CAD", "NZD"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          What does the buyer receive?
          <textarea
            name="details"
            rows={3}
            required
            maxLength={2000}
            defaultValue={o?.details}
          />
        </label>
        <div className="pair">
          <label>
            Agent goal
            <select name="goal" defaultValue={o?.goal}>
              {[
                "Sell offer",
                "Book a call",
                "Join list",
                "Keep talking",
                "Research",
              ].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <Keyword id={o?.id} />
        </div>
        <label>
          Agent instructions
          <textarea
            name="instructions"
            placeholder="How to qualify interest, handle objections and hand off to you"
            maxLength={2000}
            defaultValue={o?.instructions}
          />
        </label>
        <div className="row">
          <button>{o ? "Save changes" : "Add offer"}</button>
          {o && (
            <button
              className="secondary"
              name="archive"
              value="yes"
              formNoValidate
            >
              Archive
            </button>
          )}
        </div>
      </form>
    );
  }
  return (
    <Shell active="/offers">
      <div className="eyebrow">04 · Convert</div>
      <h1>Your offers</h1>
      <p>
        Set prices and choose the goal for each offer. Agent instructions are
        saved for review. Attach a PDF in Store to list a paid offer.
      </p>
      {s.role !== "member" && (
        <Link className="blue" href="/automations">
          Test keywords in Automations →
        </Link>
      )}
      <KeywordList
        items={items.map(({ id, name, keyword }) => ({ id, name, keyword }))}
      >
        <div className="columns">
          <section>
            {!items.length && (
              <StudioEmpty compact icon="offers" title="No offers yet">
                {s.role === "member"
                  ? "Ask a workspace manager to add a product or service."
                  : "Add a product or service, its price and the action you want readers to take."}
              </StudioEmpty>
            )}
            {items.map((o) => (
              <article
                key={o.id + o.updatedAt.toISOString()}
                className="panel mb-4"
              >
                <div className="row">
                  <h3>{o.name}</h3>
                  <strong>
                    {o.currency} {(o.price / 100).toFixed(2)}
                  </strong>
                </div>
                <p>{o.details}</p>
                <div className="hint">
                  For{" "}
                  {people.find((p) => p.id === o.avatarId)?.name ??
                    "your studio reader"}
                </div>
                <div className="eyebrow">
                  {o.goal} · {o.keyword || "No keyword"}
                </div>
                {s.role !== "member" && (
                  <details className="mt-4">
                    <summary>Edit offer</summary>
                    {editor(o)}
                  </details>
                )}
              </article>
            ))}
          </section>
          {s.role !== "member" && (
            <section key={items.length} className="panel">
              <h2>New offer</h2>
              {editor()}
            </section>
          )}
        </div>
      </KeywordList>
    </Shell>
  );
}
