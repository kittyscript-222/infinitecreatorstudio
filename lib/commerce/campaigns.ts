import { sql } from "drizzle-orm";
import { z } from "zod";
import { scopedDb } from "../db/scoped";
import { instant } from "../calendar";

import { campaignReady } from "./mail";
const draft = z.object({
  subject: z
    .string()
    .trim()
    .min(1)
    .max(140)
    .regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(10000),
});
type Campaign = {
  id: string;
  subject: string;
  body: string;
  scheduled: Date | null;
  cancelled: Date | null;
  recipients: number;
  sent: number;
  pending: number;
  failed: number;
  skipped: number;
};
export function campaigns(user: string, w: string) {
  const { run } = scopedDb(user, w);
  return {
    list: () =>
      run(
        async (tx) =>
          (
            await tx.execute<Campaign>(sql`
 select c.*,r.* from (select * from campaigns where workspace_id=${w} order by created_at desc limit 50) c
 cross join lateral (select count(*) filter(where state='sent')::int sent,count(*) filter(where state='queued')::int pending,
 count(*) filter(where state in ('failed','bounced','complained'))::int failed,count(*) filter(where state='skipped')::int skipped
 from mail_jobs where workspace_id=${w} and campaign=c.id) r order by c.created_at desc`)
          ).rows,
      ),
    save: (input: unknown) =>
      run(async (tx, role) => {
        const parsed = draft.safeParse(input);
        if (role === "member" || !parsed.success) return;
        const { subject, body } = parsed.data;
        return (
          await tx.execute<{ id: string }>(
            sql`insert into campaigns(workspace_id,subject,body) values(${w},${subject},${body}) returning id`,
          )
        ).rows[0].id;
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
    schedule: (id: string, date: string, zone: string) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !campaignReady() ||
          !z.uuid().safeParse(id).success
        )
          return false;
        const at = instant(date, zone);
        if (+at < Date.now() + 60000 || +at > Date.now() + 90 * 86400000)
          return false;
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${w},91))`,
        );
        const [row] = (
          await tx.execute<{ n: number }>(sql`
 select count(*)::int n from subscribers s where s.workspace_id=${w} and s.status='Subscribed' and s.consent is not null
 and exists(select from shops where workspace_id=${w} and published and optin)
 and not exists(select from campaigns where workspace_id=${w} and cancelled is null and scheduled between ${at.toISOString()}::timestamptz-interval '24 hours' and ${at.toISOString()}::timestamptz+interval '24 hours')`)
        ).rows;
        if (!row.n || row.n > 5000) return false;
        const updated = await tx.execute(
          sql`update campaigns set scheduled=${at.toISOString()} where workspace_id=${w} and id=${id} and scheduled is null and cancelled is null`,
        );
        if (!updated.rowCount) return false;
        const jobs =
          await tx.execute(sql`insert into mail_jobs(workspace_id,campaign,kind,target,email,due)
 select workspace_id,${id},${"campaign-" + id},id,email,${at.toISOString()} from subscribers where workspace_id=${w} and status='Subscribed' and consent is not null limit 5001`);
        if (!jobs.rowCount || jobs.rowCount > 5000)
          throw Error("Audience changed");
        await tx.execute(
          sql`update campaigns set recipients=${jobs.rowCount} where workspace_id=${w} and id=${id}`,
        );
        return true;
      }),
  };
}
