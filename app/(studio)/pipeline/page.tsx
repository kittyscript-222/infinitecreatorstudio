import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import { currentAccount } from "@/lib/account";
import Pager, { pageNumber, pageSize } from "../pager";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { inbox } from "@/lib/db/inbox";
import { stages } from "@/lib/agent";
import { redirect } from "next/navigation";
import Link from "next/link";
export const metadata = workspacePage("Sales Pipeline");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const page = pageNumber((await searchParams).page);
  const s = await context();
  if (s.role === "member") redirect("/overview");
  const rows = await inbox(
      s.userId,
      s.id,
      (await currentAccount()).connection,
    ).list(undefined, "", (page - 1) * pageSize, pageSize + 1),
    leads = rows.slice(0, pageSize);
  return (
    <Shell active="/pipeline">
      <div className="eyebrow">04 · Convert</div>
      <h1>Pipeline</h1>
      <div className="row">
        <p>
          Conversations appear newest first. Counts reflect this page. Open a
          card to change its stage, add a note or take over.
        </p>
        <Link href="/agents" className="button">
          Open inbox
        </Link>
      </div>
      {!leads.length && page === 1 ? (
        <StudioEmpty
          icon="inbox"
          title="Your first lead starts in the inbox"
          actions={
            <Link className="button" href="/agents#practice">
              Practice a conversation →
            </Link>
          }
        >
          Try a sample message, then open the conversation to assign a stage and
          add a note.
        </StudioEmpty>
      ) : (
        <div
          className="sales-board"
          role="region"
          aria-label="Lead stages"
          tabIndex={0}
        >
          {stages.map((stage) => {
            const rows = leads.filter((l) => l.stage === stage);
            return (
              <section key={stage}>
                <div className="row eyebrow">
                  {stage}
                  <span>{rows.length}</span>
                </div>
                {!rows.length && (
                  <div className="inset text-center hint">Empty</div>
                )}
                {rows.map((l) => (
                  <Link
                    key={l.id}
                    href={"/agents?lead=" + l.id}
                    className="panel block mt-4"
                  >
                    <strong>@{l.handle}</strong>
                    <p className="hint">
                      {l.connection === "practice" ? "Practice · " : ""}
                      {l.lastInbound.toISOString().slice(0, 10)}
                    </p>
                    {l.paused ? (
                      <span className="chip chip-amber">
                        {l.blocked ? "Opted out" : "Paused"}
                      </span>
                    ) : Date.now() - +l.lastInbound > 172800000 ? (
                      <span className="chip chip-accent">
                        Quiet for 2+ days
                      </span>
                    ) : null}
                  </Link>
                ))}
              </section>
            );
          })}
        </div>
      )}
      <Pager path="/pipeline" page={page} more={rows.length > pageSize} />
    </Shell>
  );
}
