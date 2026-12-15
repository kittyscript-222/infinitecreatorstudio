import { workspacePage } from "@/lib/site-metadata";
import { customerProfiles } from "@/lib/db/customers";
import { choices } from "@/lib/customers";
import { campaigns, type Campaign } from "@/lib/db/creator-plans";
import { inbox } from "@/lib/db/inbox";
import { replyPlan } from "@/lib/agent";
import { isStop } from "@/lib/inbound";
import Shell from "@/app/shell";
import { currentAccount } from "@/lib/account";
import { context } from "@/lib/context";
import { content } from "@/lib/db/content";
import { planning } from "@/lib/db/planning";
import { configured } from "@/lib/ai/provider";
import { store } from "@/lib/commerce/store";
import { sql } from "drizzle-orm";
import { createDraft } from "../create";
import { requestSchema } from "@/lib/ai/model";
import WeekBoard from "./board";

export const metadata = workspacePage("Weekly Planner");
export default async function WeekPage() {
  const s = await context(),
    { active } = await currentAccount(),
    account = active?.id,
    id = s.id,
    user = s.userId;
  const db = content(user, id);
  const [posts, offers, ideas, trends, orders, policy, initial, people] =
    await Promise.all([
      planning(user, id).stats(account),
      s.offers(),
      db.list("idea", 12, account),
      db.list("trend", 5, account),
      !account && s.role !== "member" ? store(user, id).orders() : [],
      s.role === "member" ? undefined : inbox(user, id).policy(),
      campaigns(user, id, account).list(),
      customerProfiles(user, id).list(),
    ]);
  async function persist(
    item: Omit<Campaign, "revision"> & { revision?: number },
    remove: boolean,
  ) {
    "use server";
    const c = await context(id);
    if (c.userId !== user || (await currentAccount()).active?.id !== account)
      return;
    const db = campaigns(user, id, account);
    if (remove === true) return (await db.remove(item)) ? 1 : undefined;
    return db.save(item);
  }
  async function generate(input: unknown) {
    "use server";
    const c = await context(id);
    if (c.userId !== user || (await currentAccount()).active?.id !== account)
      return { error: "Account changed. Reload the plan." };
    return createDraft(id, { ...requestSchema.parse(input), account });
  }
  async function simulate(body: string, channel: string) {
    "use server";
    const c = await context(id);
    if (
      c.role === "member" ||
      c.userId !== user ||
      typeof body !== "string" ||
      !body.trim() ||
      body.length > 500 ||
      !["DM", "Comment"].includes(channel) ||
      (await currentAccount()).active?.id !== account
    )
      return "Check your account and sample.";
    const plan = replyPlan(
      { body, channel, sent: new Date() },
      {
        turns: 0,
        paused: false,
        stage: "New",
        product: null,
        blocked: isStop(body),
      },
      await c.offers(),
      await inbox(user, id).policy(),
    );
    return plan.reason || plan.suggestion || "Review this reply personally.";
  }
  async function insights() {
    "use server";
    const c = await context(id);
    if (
      c.role === "member" ||
      c.userId !== user ||
      !account ||
      account.startsWith("manual:") ||
      (await currentAccount()).active?.id !== account
    )
      throw Error("Account unavailable");
    return c.run(async (tx, role) => {
      if (role === "member") throw Error("Access changed");
      return (
        await tx.execute<{ topic: string; n: number }>(sql`
 with activity as (
 select case
 when m.body ~* '\\m(price|cost|pricing|afford|expensive|how much)\\M' then 'Pricing'
 when m.body ~* '\\m(book|schedule|availability|appointment)\\M' then 'Booking'
 when m.body ~* '\\m(beginner|start|first step|new to)\\M' then 'Getting started'
 when m.body ~* '\\m(hours|minutes|how long|time)\\M' then 'Time commitment'
 when strpos(m.body,'?')>0 then 'Other questions' end as topic
 from inbox_messages m join inbox_leads l on l.workspace_id=m.workspace_id and l.id=m.lead
 where m.workspace_id=${id} and l.connection=${account} and m.state='inbound'
 and m.channel in ('DM','Comment') and not l.blocked and m.created_at>=now()-interval '30 days'
 order by m.created_at desc limit 1000)
 select topic,count(*)::int as n from activity where topic is not null group by topic order by n desc,topic
 `)
      ).rows;
    });
  }
  return (
    <Shell active="/week">
      <div className="eyebrow blue">
        Creative director · {active ? "@" + active.handle : "All accounts"}
      </div>
      <h1>Create my week</h1>
      <WeekBoard
        key={user + id + account}
        storage={JSON.stringify([user, id, account])}
        cloud={{ initial, persist }}
        generate={generate}
        simulate={policy ? simulate : undefined}
        insights={
          active && !active.manual && s.role !== "member" ? insights : undefined
        }
        posts={posts.map(
          ({
            id,
            title,
            format,
            platform,
            published,
            reach,
            likes,
            shares,
            comments,
            saves,
          }) => ({
            id,
            title,
            format,
            platform,
            published,
            reach,
            likes,
            shares,
            comments,
            saves,
          }),
        )}
        receipts={
          !account && s.role !== "member"
            ? orders
                .filter((o) => !o.revoked_at)
                .map(({ id, label, amount, currency, paid_at }) => ({
                  id,
                  label,
                  amount,
                  currency,
                  paid: paid_at,
                }))
            : undefined
        }
        customers={choices(people)}
        offers={offers.map(({ id, name, keyword, avatarId }) => ({
          id,
          name,
          keyword,
          avatarId,
        }))}
        sources={[...ideas, ...trends].map((i) => ({
          name: i.title,
          kind: i.kind,
          copy: i.data.lines.join("\n"),
        }))}
        ai={configured()}
        rules={
          policy && {
            enabled: policy.enabled,
            automatic: policy.automatic,
            cap: policy.cap,
          }
        }
      />
    </Shell>
  );
}
