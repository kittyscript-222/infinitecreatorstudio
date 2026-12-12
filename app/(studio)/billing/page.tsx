import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import Shell from "@/app/shell";
import { clearExamples } from "../create";
export default async function Page() {
  const s = await context(),
    db = content(s.userId, s.id),
    { balance, events } = await db.ledger();
  return (
    <Shell active="/billing">
      <div className="eyebrow">Setup</div>
      <h1>Credits and preferences</h1>
      <div className="columns">
        <section className="panel">
          <h2>{balance} credits</h2>
          <p>
            Templates and PNG exports are free. AI actions reserve credits
            before a request and refund them on failure.
          </p>
          {!events.length
            ? "No transactions yet."
            : events.map((e) => (
                <div className="row py-2" key={e.id}>
                  <span>
                    {e.createdAt.toISOString().slice(0, 10)} · {e.kind}
                  </span>
                  {e.amount}
                </div>
              ))}
        </section>
        <section className="panel">
          <h2>Editorial memory</h2>
          <p>
            When learning is enabled in Train your voice, recent saved rewrites
            become examples for future drafts in this brand. Clearing examples
            keeps version history.
          </p>
          {s.role !== "member" && (
            <form action={clearExamples.bind(null, s.id)}>
              <button className="secondary">Clear saved examples</button>
            </form>
          )}
          <div className="eyebrow">
            {(await db.examples()).length} current examples
          </div>
        </section>
      </div>
    </Shell>
  );
}
