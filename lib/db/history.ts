import { reportFailure } from "../failures";
import { graphAccess } from "../instagram-assets";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { config, openToken } from "../instagram";
import { isStop } from "../inbound";
import { digest, scopedDb } from "./scoped";

const person = z.object({
  id: z.string().regex(/^\d{1,40}$/),
  username: z.string().max(80).optional(),
});
const item = z.object({
  id: z.string().min(1).max(512),
  from: person,
  to: z.object({ data: z.array(person).length(1) }).optional(),
  message: z.string().optional(),
  text: z.string().optional(),
  created_time: z.string().optional(),
  timestamp: z.string().optional(),
});
const page = z.object({
  data: z.array(z.unknown()).max(100),
  paging: z
    .object({
      next: z.string().optional(),
      cursors: z.object({ after: z.string().max(2048).optional() }).optional(),
    })
    .optional(),
});
const group = z.object({
  messages: page.optional(),
  comments: page.optional(),
});
type Event = {
  sender: string;
  handle: string;
  body: string;
  sent: Date;
  remote: string;
  channel: string;
  key: string;
  stop: boolean;
};
export async function importHistory(
  user: string,
  w: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const c = config();
  if (
    !c ||
    process.env.INSTAGRAM_INBOX !== "true" ||
    !/^\d{1,40}$/.test(account)
  )
    return;
  const { run } = scopedDb(user, w);
  const a = await run(async (tx, role) => {
    if (role === "member") return;
    return (
      await tx.execute<{ id: string; sealed: string }>(
        sql`update instagram_accounts set history_at=now() where workspace_id=${w} and account=${account} and expires>now() and (history_at is null or history_at<now()-interval '5 minutes') returning id,sealed`,
      )
    ).rows[0];
  });
  if (!a) return;
  const token = openToken(a.sealed, c.key, w + ":" + account);
  const events = new Map<string, Event>();
  const now = Date.now(),
    signal = AbortSignal.timeout(20000);
  let partial = false,
    success = 0;
  for (const dm of [true, false]) {
    const url = new URL(
      `${graphAccess(token).origin}/${c.version}/${account}/${dm ? "conversations" : "media"}`,
    );
    url.searchParams.set(
      "fields",
      dm
        ? "id,messages.limit(25){id,created_time,from,to,message}"
        : "id,comments.limit(50){id,timestamp,from,text}",
    );
    url.searchParams.set("limit", dm ? "20" : "10");
    if (dm) url.searchParams.set("platform", "instagram");
    try {
      for (let i = 0; i < 3; i++) {
        const res = await send(url.toString(), {
          headers: { Authorization: "Bearer " + graphAccess(token).token },
          cache: "no-store",
          redirect: "error",
          signal,
        });
        if (!res.ok) throw Error("History unavailable");
        const batch = page.parse(await res.json());
        success++;
        for (const entry of batch.data.slice(0, dm ? 20 : 10)) {
          const row = group.parse(entry);
          const children = dm ? row.messages : row.comments;
          if (!children) {
            partial = true;
            continue;
          }
          if (children.paging?.next) partial = true;
          for (const raw of children.data.slice(0, dm ? 25 : 50)) {
            const parsed = item.safeParse(raw);
            if (!parsed.success) {
              partial = true;
              continue;
            }
            const m = parsed.data,
              out = m.from.id === account;
            if (!dm && out) continue;
            const other = out ? m.to?.data[0] : m.from;
            const body = (dm ? m.message : m.text)?.trim();
            const sent = new Date((dm ? m.created_time : m.timestamp) || "");
            if (
              !other ||
              other.id === account ||
              !body ||
              body.length > 4000 ||
              !Number.isFinite(+sent) ||
              +sent > now ||
              +sent < now - 30 * 86400000
            )
              continue;
            const channel = dm ? (out ? "Sent DM" : "DM") : "Comment";
            const key = digest(JSON.stringify([account, channel, m.id]));
            events.set(key, {
              sender: other.id,
              handle: other.username || other.id,
              body,
              sent,
              remote: m.id,
              channel,
              key,
              stop: !out && isStop(body),
            });
          }
        }
        if (!dm || !batch.paging?.next) break;
        const cursor = batch.paging.cursors?.after;
        if (!cursor || i === 2) {
          partial = true;
          break;
        }
        url.searchParams.set("after", cursor);
      }
    } catch (failure) {
      reportFailure("inbox.history", failure);
      partial = true;
    }
  }
  if (!success) throw Error("No history available");
  // Keep each write transaction short and lock events in webhook order.
  const rows = [...events.values()].sort(
    (x, y) => x.sender.localeCompare(y.sender) || x.key.localeCompare(y.key),
  );
  let count = 0;
  for (let start = 0; start < rows.length; start += 50) {
    await run(async (tx, role) => {
      if (
        role === "member" ||
        !(
          await tx.execute(
            sql`select id from instagram_accounts where workspace_id=${w} and id=${a.id} and expires>now() for share`,
          )
        ).rowCount
      )
        throw Error("Connection changed");
      const batch = rows.slice(start, start + 50);
      // Acquire all delivery locks before the next statement takes its snapshot.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(key,0))
        from jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) as r(sender text,key text)
        order by sender,key`);
      const inserted = await tx.execute(sql`
        with fresh as materialized (
          select r.* from jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
            as r(sender text,handle text,body text,sent timestamptz,remote text,channel text,key text,stop boolean)
          where not exists(select from inbox_messages m where m.workspace_id=${w} and m.event=r.key)
            and not exists(select from inbox_messages m join inbox_leads l on l.id=m.lead
              where m.workspace_id=${w} and l.connection=${a.id} and m.remote=r.remote and m.state='sent')
        ), threads as (
          insert into inbox_leads(workspace_id,connection,sender,handle,last_inbound,blocked,paused,stage)
          select ${w},${a.id},sender,(array_agg(handle order by sent desc))[1],max(sent),
            bool_or(stop),bool_or(stop),case when bool_or(stop) then 'Closed' else 'New' end
          from fresh group by sender order by sender
          on conflict(workspace_id,connection,sender) do update set
            last_inbound=greatest(inbox_leads.last_inbound,excluded.last_inbound),
            blocked=inbox_leads.blocked or excluded.blocked,
            paused=inbox_leads.paused or excluded.blocked,
            stage=case when excluded.blocked then 'Closed' else inbox_leads.stage end,
            revision=inbox_leads.revision+case when excluded.blocked or excluded.last_inbound>inbox_leads.last_inbound then 1 else 0 end
          returning id,sender
        )
        insert into inbox_messages(workspace_id,lead,event,channel,body,remote,sent,state)
        select ${w},threads.id,fresh.key,channel,body,remote,sent,'history'
        from fresh join threads using(sender)`);
      count += inserted.rowCount ?? 0;
    });
  }
  return { count, partial };
}
