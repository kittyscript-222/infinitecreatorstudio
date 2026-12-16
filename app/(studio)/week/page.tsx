import { digest } from "@/lib/db/scoped";
import { intelligence } from "@/lib/db/intelligence";
import { workspaceLimits } from "@/lib/db/tier";
import { track } from "@/lib/trace";
import { z } from "zod";
import { score } from "@/lib/ai/model";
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
export default async function WeekPage({
  searchParams,
}: {
  searchParams: Promise<{
    post?: string;
    idea?: string;
    campaign?: string;
    watch?: string;
    version?: string;
  }>;
}) {
  const { post, campaign, idea, watch, version } = await searchParams;
  const s = await context(),
    { active } = await currentAccount(),
    account = active?.id,
    id = s.id,
    user = s.userId;
  const db = content(user, id);
  const refs =
    watch !== undefined &&
    s.role !== "member" &&
    (await workspaceLimits(user, id)).automatic
      ? await intelligence(user, id, account).watch.read()
      : null;
  const candidate = refs?.value?.[Number(watch)];
  const reference =
    candidate &&
    version ===
      digest(JSON.stringify([id, account, refs?.revision, candidate.url]))
      ? candidate
      : null;
  const [
    posts,
    offers,
    ideas,
    trends,
    orders,
    policy,
    initial,
    people,
    occupied,
  ] = await Promise.all([
    planning(user, id).stats(account, z.uuid().safeParse(post).data),
    s.offers(),
    db.list("idea", 12, account),
    db.list("trend", 5, account),
    !account && s.role !== "member" ? store(user, id).orders() : [],
    s.role === "member" ? undefined : inbox(user, id).policy(),
    campaigns(user, id, account).list(),
    customerProfiles(user, id).list(),
    planning(user, id).occupied(account),
  ]);
  const savedIdea =
    idea && z.uuid().safeParse(idea).success ? await db.item(idea) : undefined;
  const selectedIdea =
    savedIdea?.kind === "idea" &&
    !savedIdea.archived &&
    (!account || account === savedIdea.data.brandId)
      ? savedIdea.data
      : undefined;
  async function readKit(ids: string[]) {
    "use server";
    return track("action.week.readKit", async () => {
      const c = await context(id);
      if (c.userId !== user || (await currentAccount()).active?.id !== account)
        throw Error("Account changed");
      const rows = await planning(user, id).campaignDrafts(
        z.array(z.uuid()).min(1).max(30).parse(ids),
        account,
      );
      return rows.map(({ id, data, review }) => {
        const report = score(data);
        const weakest = [...report.dims].sort((a, b) => a[1] - b[1])[0];
        return {
          id,
          review,
          lines: data.lines,
          caption: data.caption,
          score: report.total,
          note:
            weakest[1] >= 8
              ? "Review facts and brand voice before approving."
              : ((
                  {
                    "Opening hook": "Try an opening of 4 to 11 words.",
                    Pacing:
                      "Tighten line " +
                      report.drop +
                      ", the longest in this draft.",
                    "Share or DM":
                      "Consider inviting a share or a direct message.",
                    "Save utility": "Add a step the reader can save for later.",
                  } as Record<string, string>
                )[weakest[0]] ??
                "Check that the main topic is clear in the copy."),
        };
      });
    });
  }
  async function persist(
    item: Omit<Campaign, "revision"> & { revision?: number },
    remove: boolean,
  ) {
    "use server";
    return track("action.week.persist", async () => {
      const c = await context(id);
      if (c.userId !== user || (await currentAccount()).active?.id !== account)
        return;
      const db = campaigns(user, id, account);
      if (remove === true) return (await db.remove(item)) ? 1 : undefined;
      return db.save(item);
    });
  }
  async function generate(input: unknown) {
    "use server";
    return track("action.week.generate", async () => {
      const c = await context(id);
      if (c.userId !== user || (await currentAccount()).active?.id !== account)
        return { error: "Account changed. Reload the plan." };
      return createDraft(id, { ...requestSchema.parse(input), account });
    });
  }
  async function simulate(body: string, channel: string) {
    "use server";
    return track("action.week.simulate", async () => {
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
    });
  }
  async function insights() {
    "use server";
    return track("action.week.insights", async () => {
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
    });
  }
  return (
    <Shell active="/week">
      <div className="eyebrow blue">
        Creative director · {active ? "@" + active.handle : "All accounts"}
      </div>
      <h1>Create my week</h1>
      {watch !== undefined && !reference && (
        <p role="alert">
          Source unavailable. Check your profile and reopen the watchlist.
        </p>
      )}
      {idea && !selectedIdea && (
        <p role="alert">
          Idea unavailable. Check the selected profile and Idea Bank.
        </p>
      )}
      <WeekBoard
        key={user + id + account}
        storage={JSON.stringify([user, id, account])}
        idea={
          reference
            ? {
                title: reference.title,
                watchUrl: reference.url,
                notes: "",
                platform: reference.network,
              }
            : selectedIdea
              ? {
                  title: selectedIdea.lines[0],
                  notes: selectedIdea.caption,
                  platform: selectedIdea.platform,
                }
              : undefined
        }
        seed={posts.find((p) => p.id === post)?.id}
        occupied={occupied}
        now={new Date()}
        readKit={readKit}
        cloud={{
          initial,
          persist,
          suggested: z.uuid().safeParse(campaign).data,
        }}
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
                .map(
                  ({ id, label, amount, currency, paid_at, origin_post }) => ({
                    origin: origin_post,
                    id,
                    label,
                    amount,
                    currency,
                    paid: paid_at,
                  }),
                )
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
