import { workspacePage } from "@/lib/site-metadata";
import StudioEmpty from "@/app/studio-empty";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import Shell from "@/app/shell";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import { intents } from "@/lib/ai/model";
import { ideaBank } from "@/lib/db/idea-bank";
import { editorial } from "@/lib/db/editorial";
import Collection from "../collection";
import Feed from "./feed";
import "./ideas.css";

export const metadata = workspacePage("Idea Bank");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    example?: string;
    hook?: string;
    from?: string;
    expand?: string;
    compose?: string;
    goal?: string;
    page?: string;
  }>;
}) {
  const { example, hook, from, expand, compose, goal, page } =
    await searchParams;
  if (example || from || expand || compose === "1")
    return <Collection kind="idea" {...{ example, hook, from, expand }} />;
  const { id, userId } = await context();
  const account = (await currentAccount()).active?.id;
  const selected = z.enum(intents).optional().catch(undefined).parse(goal);
  const feed = await ideaBank(userId, id, account).feed(
    selected,
    z.coerce.number().int().positive().catch(1).parse(page),
  );
  const href = (n: number) =>
    "/ideas?page=" + n + (selected ? "&goal=" + selected : "");
  async function remove(key: string, sequence: number) {
    "use server";
    const c = await context(id);
    if (c.userId !== userId || (await currentAccount()).active?.id !== account)
      return false;
    const db = editorial(userId, id);
    const row = (await db.detail(z.uuid().parse(key)))?.piece;
    if (
      row?.kind !== "idea" ||
      !row.data.radarKey ||
      (account && row.data.brandId !== account)
    )
      return false;
    const result = await db.act({
      id: key,
      sequence,
      action: "archive",
      note: "Removed from Idea Bank",
    });
    if ("error" in result) return false;
    for (const path of ["/ideas", "/trends", "/overview", "/content"])
      revalidatePath(path);
    return true;
  }
  return (
    <Shell active="/ideas">
      <div className="eyebrow">01 · Research</div>
      <h1>Ready to re-create</h1>
      <div className="bank-intro">
        <p>
          Every idea is tagged with the job it does. Build it as a designed
          carousel, or as a talking head script that runs up to 60 seconds.
        </p>
        <Link className="button secondary" href="/trends">
          Research more trends
        </Link>
      </div>
      <nav className="bank-tabs" aria-label="Filter saved ideas">
        {["All", ...intents].map((g) => (
          <Link
            key={g}
            scroll={false}
            aria-current={g === (selected ?? "All") ? "page" : undefined}
            href={g === "All" ? "/ideas" : "/ideas?goal=" + g}
          >
            {g}
          </Link>
        ))}
        <Link className="bank-compose" href="/ideas?compose=1">
          Create &amp; browse drafts →
        </Link>
      </nav>
      {feed.rows.length ? (
        <Feed
          key={userId + id + account + selected + feed.page}
          storage={"ics:ideas:" + userId + ":" + id + ":" + (account ?? "all")}
          rows={feed.rows}
          remove={remove}
        />
      ) : (
        <StudioEmpty
          icon="ideas"
          title={
            selected
              ? "No saved " + selected + " ideas yet"
              : "Save your first idea"
          }
          actions={
            selected ? (
              <Link className="blue" href="/ideas">
                Show all ideas →
              </Link>
            ) : (
              <Link className="button" href="/trends">
                Explore Trend Radar →
              </Link>
            )
          }
        >
          Pick a hook in Trend Radar and tap Save. Your workspace will see the
          post here with its alternative hooks.
        </StudioEmpty>
      )}
      {feed.pages > 1 && (
        <nav className="bank-pages" aria-label="Saved ideas pages">
          {feed.page > 1 && <Link href={href(feed.page - 1)}>← Previous</Link>}
          {feed.page} of {feed.pages}
          {feed.page < feed.pages && (
            <Link href={href(feed.page + 1)}>Next →</Link>
          )}
        </nav>
      )}
    </Shell>
  );
}
