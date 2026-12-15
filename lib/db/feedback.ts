import { sql } from "drizzle-orm";
import { db, identify, scopedDb } from "./scoped";
import { audit } from "./schema";
import {
  guidance,
  type Ticket,
  type BoardItem,
  type Submission,
} from "../feedback";
import { reportFailure } from "../failures";
import { UserError } from "../user-error";
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function board(tx: Tx) {
  return (
    await tx.execute<BoardItem>(
      sql`select b.id,b.title,b.detail,b.stage,coalesce(c.total,0)::int as votes,v.voter is not null as voted from studio_board b left join studio_vote_counts() c on c.item=b.id left join studio_votes v on v.item=b.id and v.voter=current_actor() order by votes desc,b.updated desc limit 200`,
    )
  ).rows;
}
export function feedback(user: string, workspace: string) {
  const { run } = scopedDb(user, workspace);
  const mine = sql`author=current_actor() and workspace_id=current_workspace()`;
  return {
    read: (page = 0) =>
      run(async (tx) => {
        const rows = (
          await tx.execute<Ticket>(
            sql`select id,kind,area,detail,state,reply,rating,reason,learn,attachment is not null as attached,updated::text from studio_reports where ${mine} order by updated desc,id limit 21 offset ${page * 20}`,
          )
        ).rows;
        return {
          mine: rows.slice(0, 20),
          more: rows.length > 20,
          board: await board(tx),
        };
      }),
    submit: (v: Submission, media?: { data: Buffer; mime: string }) =>
      run(async (tx) => {
        const meta = v.diagnostics
          ? JSON.stringify({
              ...v.diagnostics,
              version:
                process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 10) || "local",
            })
          : null;
        await tx.execute(
          sql`insert into studio_reports(id,author,workspace_id,kind,area,detail,rating,reason,diagnostics,notify,learn,severity,attachment,mime) values(${v.id},current_actor(),current_workspace(),${v.kind},${v.area},${v.detail},${v.rating ?? null},${v.reason ?? null},${meta}::jsonb,${v.notify},${v.learn},${v.kind === "Bug" ? v.severity : 1},${media?.data ?? null},${media?.mime ?? null}) on conflict(id) do nothing`,
        );
      }),
    remove: (id: string) =>
      run(async (tx) => {
        await tx.execute(
          sql`delete from studio_reports where id=${id} and ${mine}`,
        );
      }),
    vote: (id: string, yes: boolean) =>
      run(async (tx) => {
        await tx.execute(
          yes
            ? sql`insert into studio_votes(item,voter) select id,current_actor() from studio_board where id=${id} and stage<>'Shipped' on conflict do nothing`
            : sql`delete from studio_votes where item=${id} and voter=current_actor()`,
        );
      }),
    preferences: async () => {
      try {
        return await run(async (tx) =>
          (
            await tx.execute<{ reason: keyof typeof guidance }>(
              sql`select reason from studio_reports where ${mine} and learn and rating=-1 group by reason order by max(created) desc limit 3`,
            )
          ).rows
            .map((x) => guidance[x.reason])
            .filter(Boolean),
        );
      } catch (error) {
        reportFailure("feedback.preference", error);
        return [];
      }
    },
  };
}
export type AdminRequest = {
  id: string;
  severity: number;
  state: string;
  reply: string;
  revision: number;
};
export function support(user: string, host: string) {
  function run<T>(action: string, fn: (tx: Tx) => Promise<T>) {
    if (!host || host !== process.env.ADMIN_HOST) throw Error("Access denied");
    return db.transaction(async (tx) => {
      await identify(tx, user);
      if (
        !(
          await tx.execute(
            sql`select 1 from users where id=current_actor() and is_platform_admin and email_verified is not null and not disabled for share`,
          )
        ).rowCount
      )
        throw Error("Access denied");
      await tx
        .insert(audit)
        .values({ actor: user, action: "feedback." + action });
      return fn(tx);
    });
  }
  return {
    queue: (page: number) =>
      run("read", async (tx) => {
        const rows = (
          await tx.execute<
            Ticket & {
              severity: number;
              revision: number;
              notify: boolean;
              diagnostics: unknown;
              created: string;
              reporter: string;
            }
          >(
            sql`select id,kind,area,detail,rating,reason,reply,notify,revision,state,severity,diagnostics,created::text,updated::text,attachment is not null as attached,left(author::text,8) as reporter from studio_reports order by (resolved is null) desc,(kind='Bug') desc,severity desc,updated desc,id limit 26 offset ${25 * page}`,
          )
        ).rows;
        const metrics = (
          await tx.execute<{
            area: string;
            people: number;
            bugs: number;
            good: number;
            bad: number;
            hours: number | null;
          }>(
            sql`select area,count(distinct author)::int as people,count(*) filter(where kind='Bug' and resolved is null)::int as bugs,count(*) filter(where rating=1)::int as good,count(*) filter(where rating=-1)::int as bad,round(avg(extract(epoch from resolved-created)/3600),1)::float as hours from studio_reports group by area order by bugs desc,people desc`,
          )
        ).rows;
        const themes = (
          await tx.execute<{ area: string; theme: string; people: number }>(
            sql`select area,coalesce(reason,kind) as theme,count(distinct author)::int as people from studio_reports where rating=-1 or (kind='Bug' and resolved is null) group by 1,2 order by people desc limit 10`,
          )
        ).rows;
        return {
          rows: rows.slice(0, 25),
          more: rows.length > 25,
          metrics,
          themes,
          board: await board(tx),
        };
      }),
    attachment: (id: string) =>
      run(
        "attachment",
        async (tx) =>
          (
            await tx.execute<{ data: Buffer; mime: string }>(
              sql`select attachment as data,mime from studio_reports where id=${id} and attachment is not null`,
            )
          ).rows[0],
      ),
    change: (v: AdminRequest) =>
      run("change", async (tx) => {
        const row = (
          await tx.execute<{ email: string | null }>(
            sql`update studio_reports r set severity=${v.severity},state=${v.state},reply=${v.reply},revision=revision+1,updated=now(),resolved=case when ${v.state} in ('Resolved','Closed') then coalesce(resolved,now()) end from users u where r.id=${v.id} and revision=${v.revision} and u.id=r.author returning case when r.notify and u.email_verified is not null and not u.disabled then u.email end as email`,
          )
        ).rows[0];
        if (!row)
          throw new UserError("This request changed. Refresh before replying.");
        return row;
      }),
    publish: (title: string, detail: string, stage: string, id?: string) =>
      run("publish", async (tx) => {
        if (id)
          await tx.execute(
            sql`update studio_board set title=${title},detail=${detail},stage=${stage},updated=now() where id=${id}`,
          );
        else
          await tx.execute(
            sql`insert into studio_board(title,detail,stage) values(${title},${detail},${stage})`,
          );
      }),
    unpublish: (id: string) =>
      run("unpublish", async (tx) => {
        await tx.execute(sql`delete from studio_board where id=${id}`);
      }),
  };
}
