import { inWindow } from "./send-window";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { scopedDb, type Tx } from "../db/scoped";
import { instant } from "../calendar";

import { campaignReady } from "./mail";
import { draft, options, type Options } from "./letters";
import { eligible, reviewAudience } from "./segments";
type Campaign = {
  id: string;
  subject: string;
  body: string;
  scheduled: Date | null;
  cancelled: Date | null;
  recipients: number;
  revision: number;
  settings: Options;
  eligible: number;
  fingerprint: string;
  accepted_a: number;
  accepted_b: number;
  orders: {
    variant: string;
    currency: string;
    total: number;
    orders: number;
  }[];
  sent: number;
  pending: number;
  failed: number;
  skipped: number;
};
export function campaigns(user: string, w: string) {
  const { run } = scopedDb(user, w);
  return {
    booked: () =>
      run(async (tx, role) =>
        role === "member"
          ? []
          : (
              await tx.execute<{ scheduled: Date }>(
                sql`select scheduled from campaigns where workspace_id=${w} and cancelled is null and scheduled>=now()-interval '24 hours' order by scheduled`,
              )
            ).rows.map((r) => +r.scheduled),
      ),
    list: () =>
      run(async (tx) =>
        (
          await tx.execute<Campaign>(sql`
 select c.*,r.*,
 audience.*,
 coalesce((select json_agg(t) from (select edition as variant,currency,sum(amount) total,count(*) orders from purchases where workspace_id=c.workspace_id and newsletter=c.id and paid_at is not null and revoked_at is null group by edition,currency) t),'[]') orders
 from (select * from campaigns where workspace_id=${w} order by created_at desc limit 50) c
 cross join lateral (${reviewAudience} and c.scheduled is null and c.cancelled is null) audience
 cross join lateral (select count(*) filter(where state='sent')::int sent,
 count(*) filter(where state='sent' and variant='A')::int accepted_a,count(*) filter(where state='sent' and variant='B')::int accepted_b,count(*) filter(where state='queued')::int pending,
 count(*) filter(where state in ('failed','bounced','complained'))::int failed,count(*) filter(where state='skipped')::int skipped
 from mail_jobs where workspace_id=${w} and campaign=c.id) r order by c.created_at desc`)
        ).rows.map((c) => ({ ...c, settings: options.parse(c.settings) })),
      ),
    save: (
      input: unknown,
      edit?: { id: string; revision: number },
      job?: string,
    ) =>
      run(async (tx, role) => {
        const parsed = draft.safeParse(input);
        if (role === "member" || !parsed.success) return;
        const { subject, body, ...settings } = parsed.data;
        const json = JSON.stringify(settings);
        if (edit) {
          if (
            !z.uuid().safeParse(edit.id).success ||
            !Number.isSafeInteger(edit.revision)
          )
            return;
          const updated = await tx.execute(
            sql`update campaigns set subject=${subject},body=${body},settings=${json}::jsonb,revision=revision+1 where workspace_id=${w} and id=${edit.id} and revision=${edit.revision} and scheduled is null and cancelled is null`,
          );
          return updated.rowCount ? edit.id : undefined;
        }
        const id = (
          await tx.execute<{ id: string }>(
            sql`insert into campaigns(workspace_id,subject,body,settings) values(${w},${subject},${body},${json}::jsonb) returning id`,
          )
        ).rows[0].id;
        if (
          job &&
          !(
            await tx.execute(
              sql`update generation_jobs set state='done',result=array[${id}::uuid] where workspace_id=${w} and key=${job} and action='newsletter' and state='pending'`,
            )
          ).rowCount
        )
          throw Error("Expired generation");
        return id;
      }),
    cancel: (id: string) =>
      run(async (tx, role) => {
        if (role === "member" || !z.uuid().safeParse(id).success) return false;
        const result = await tx.execute(
          sql`update campaigns set cancelled=now() where workspace_id=${w} and id=${id} and cancelled is null`,
        );
        if (!result.rowCount) return false;
        await tx.execute(
          sql`update mail_jobs set state='skipped' where workspace_id=${w} and campaign=${id} and state='queued' and attempts=0`,
        );
        return true;
      }),
    schedule: (
      id: string,
      date: string,
      zone: string,
      revision: number,
      expected: number,
      fingerprint: string,
    ) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !campaignReady(w) ||
          !z.uuid().safeParse(id).success
        )
          return false;
        return !!(await queueCampaign(
          tx,
          w,
          id,
          instant(date, zone),
          revision,
          expected,
          fingerprint,
        ));
      }),
  };
}

export async function queueCampaign(
  tx: Tx,
  w: string,
  id: string,
  at: Date,
  revision: number,
  expected: number,
  fingerprint: string,
  cohort?: { id: string; email: string }[],
) {
  if (!inWindow(+at, Date.now())) return false;
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${w},91))`,
  );
  const [campaign] = (
    await tx.execute<{
      split: boolean;
    }>(sql`select coalesce(settings->>'alternate','')<>'' as split from campaigns where id=${id} and workspace_id=${w} and revision=${revision} and scheduled is null and cancelled is null
 and exists(select from shops where workspace_id=${w} and published and optin)
 and not exists(select from campaigns where workspace_id=${w} and cancelled is null and scheduled between ${at.toISOString()}::timestamptz-interval '24 hours' and ${at.toISOString()}::timestamptz+interval '24 hours') for update`)
  ).rows;
  if (!campaign) return false;
  const recipients =
    cohort ??
    (
      await tx.execute<{ id: string; email: string }>(
        sql`select s.id,s.email from subscribers s join campaigns c using(workspace_id) where s.workspace_id=${w} and c.id=${id} and ${eligible} order by s.id limit 5001`,
      )
    ).rows;
  if (
    recipients.length < (campaign.split ? 2 : 1) ||
    recipients.length > 5000 ||
    expected !== recipients.length ||
    createHash("sha256")
      .update(recipients.map((r) => r.id + ":" + r.email).join("\n"))
      .digest("hex") !== fingerprint
  )
    return false;
  const jobs =
    await tx.execute(sql`insert into mail_jobs(workspace_id,campaign,kind,target,email,due,variant)
 select ${w},${id},${"campaign-" + id},id,email,${at.toISOString()},case when ${campaign.split} and row_number() over(order by md5(id::text || ${id}::text))%2=0 then 'B' else 'A' end from jsonb_to_recordset(${JSON.stringify(recipients)}::jsonb) as r(id uuid,email text)`);
  if (!jobs.rowCount || jobs.rowCount > 5000) throw Error("Audience changed");
  await tx.execute(
    sql`update campaigns set scheduled=${at.toISOString()},recipients=${jobs.rowCount} where workspace_id=${w} and id=${id}`,
  );
  return recipients;
}
