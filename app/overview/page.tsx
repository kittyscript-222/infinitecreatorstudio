import { IntentChip } from "@/app/intent-chip";
import Shell from "../shell";
import Link from "next/link";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { completion, responses } from "@/lib/brand";
import { paths, intents } from "@/lib/ai/model";
import { pieces } from "@/lib/db/schema";
import { and, eq, count } from "drizzle-orm";
export default async function Overview() {
  const s = await context(),
    db = planning(s.userId, s.id);
  const [profile, items, ideas] = await Promise.all([
    s.profile(),
    db.backlog(),
    s.run((tx) =>
      tx
        .select({ n: count() })
        .from(pieces)
        .where(
          and(
            eq(pieces.workspaceId, s.id),
            eq(pieces.archived, false),
            eq(pieces.kind, "idea"),
          ),
        ),
    ),
  ]);
  const done = completion(responses(profile)),
    planned = items
      .filter((a) => a.scheduledFor && a.scheduledFor > new Date())
      .sort((a, b) => Number(a.scheduledFor) - Number(b.scheduledFor));
  return (
    <Shell>
      <div className="eyebrow blue">
        {new Intl.DateTimeFormat("en-US", {
          dateStyle: "full",
          timeZone: "UTC",
        }).format(new Date())}
      </div>
      <h1>Welcome to your studio</h1>
      <div className="row">
        <p>
          Every post has one job. Grow your audience, build your brand or make
          sales.
        </p>
        <div className="actions-inline">
          <Link className="button" href="/week">
            Create my week →
          </Link>
          <Link className="button secondary" href="/planner">
            Open planner
          </Link>
          <Link className="button secondary" href="/trends">
            Research trends
          </Link>
        </div>
      </div>
      <hr />
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {(
          [
            ["Planned", planned.length, "/planner", "upcoming posts"],
            ["Ideas in the bank", ideas[0].n, "/ideas", "ready to develop"],
            [
              "Brand profile",
              done + "%",
              "/onboarding",
              done === 100 ? "Review answers →" : "Train your voice →",
            ],
          ] as const
        ).map(([title, n, url, detail]) => (
          <Link href={url} key={title} className="panel metric">
            <div className="eyebrow">{title}</div>
            <strong>{n}</strong>
            <p>{detail}</p>
          </Link>
        ))}
        <section className="panel metric">
          <div className="eyebrow">Content mix</div>
          {intents.map((k) => {
            const n = items.filter((a) => a.intent === k).length;
            return (
              <div key={k} className="mix">
                {k}
                <progress max={items.length || 1} value={n} />
                {n}
              </div>
            );
          })}
        </section>
      </div>
      {(
        [
          ["Next up", planned, "/planner", "Open planner"],
          ["Recent drafts", items, "/carousels", "New carousel"],
        ] as const
      ).map(([label, list, url, action]) => (
        <section key={label}>
          <div className="rule">
            {label}
            <Link href={url} className="ml-auto blue text-sm">
              {action} →
            </Link>
          </div>
          {list.slice(0, 5).map((o) => (
            <Link
              key={o.id}
              href={paths[o.kind] + "/" + o.id}
              className="row border-b py-5"
            >
              <div>
                <strong>{o.title}</strong>
                <p className="hint">
                  {o.platform} · {o.kind}{" "}
                  {o.scheduledFor &&
                    " · " +
                      o.scheduledFor
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ") +
                      " UTC"}
                </p>
              </div>
              <IntentChip intent={o.intent} />
            </Link>
          ))}
          {!list.length && (
            <p>
              {label === "Next up"
                ? "Choose a draft and a date to plan your first post."
                : "Create a carousel or reel script to see it here."}
            </p>
          )}
        </section>
      ))}
      <Link className="blue inline-block mt-8" href="/team">
        Manage team →
      </Link>
    </Shell>
  );
}
