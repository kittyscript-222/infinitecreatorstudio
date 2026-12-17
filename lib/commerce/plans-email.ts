import { sql } from "drizzle-orm";
import { z } from "zod";
import { scopedDb } from "../db/scoped";
import { instant } from "../calendar";
import { options, line } from "./letters";
import { reviewAudience } from "./segments";
import { campaignReady } from "./mail";
import { queueCampaign } from "./campaigns";

const audience = options.pick({ tag: true, segment: true, exclude: true });
export const emailPlan = z
  .object({
    name: line.pipe(z.string().min(1).max(80)),
    settings: audience,
    steps: z
      .array(
        z.object({
          day: z.coerce.number().int().min(0).max(89),
          subject: line.pipe(z.string().min(1)),
          body: z.string().trim().min(1).max(10000),
        }),
      )
      .max(6),
  })
  .refine(
    ({ settings: s, steps }) =>
      (!s.tag || s.tag !== s.exclude) &&
      steps.length !== 1 &&
      steps.every((step, i) =>
        i === 0 ? step.day === 0 : step.day >= steps[i - 1].day + 2,
      ),
  );
export type Rules = z.infer<typeof audience>;
export type Plan = z.infer<typeof emailPlan> & {
  id: string;
  revision: number;
  scheduled: Date | null;
  eligible: number;
  fingerprint: string;
  sent: number;
  pending: number;
};
export class ScheduleConflict extends Error {}
export function emailPlans(user: string, w: string) {
  const { run } = scopedDb(user, w);
  return {
    list: () =>
      run(async (tx, role) => {
        if (role === "member") return [];
        return (
          await tx.execute<Plan>(sql`select c.*,
 audience.*,
 results.* from email_plans c cross join lateral (${reviewAudience}) audience cross join lateral (
 select count(*) filter(where m.state='sent')::int sent,count(*) filter(where m.state='queued')::int pending
 from campaigns a join mail_jobs m on m.campaign=a.id and m.workspace_id=a.workspace_id
 where a.workspace_id=c.workspace_id and a.flow_id=c.id) results
 where c.workspace_id=${w} and c.cancelled is null order by c.created_at desc`)
        ).rows;
      }),
    save: (input: unknown, edit?: { id: string; revision: number }) =>
      run(async (tx, role) => {
        const result = emailPlan.safeParse(input);
        if (role === "member" || !result.success) return;
        const { name, settings, steps } = result.data;
        const rules = JSON.stringify(settings),
          messages = JSON.stringify(steps);
        if (edit) {
          if (
            !z.uuid().safeParse(edit.id).success ||
            !Number.isSafeInteger(edit.revision)
          )
            return;
          return (
            await tx.execute(
              sql`update email_plans set settings=${rules}::jsonb,name=${name},steps=${messages}::jsonb,revision=revision+1 where workspace_id=${w} and id=${edit.id} and revision=${edit.revision} and scheduled is null and cancelled is null and (jsonb_array_length(steps)=0)=${steps.length === 0}`,
            )
          ).rowCount
            ? edit.id
            : undefined;
        }
        return (
          await tx.execute<{ id: string }>(
            sql`insert into email_plans(workspace_id,name,settings,steps)values(${w},${name},${rules}::jsonb,${messages}::jsonb) returning id`,
          )
        ).rows[0].id;
      }),
    stop: (id: string, revision: number) =>
      run(async (tx, role) => {
        if (
          role === "member" ||
          !z.uuid().safeParse(id).success ||
          !Number.isSafeInteger(revision)
        )
          return false;
        if (
          !(
            await tx.execute(
              sql`update email_plans set cancelled=now() where workspace_id=${w} and id=${id} and revision=${revision} and cancelled is null`,
            )
          ).rowCount
        )
          return false;
        await tx.execute(
          sql`update campaigns set cancelled=now() where workspace_id=${w} and flow_id=${id} and cancelled is null`,
        );
        await tx.execute(
          sql`update mail_jobs set state='skipped' where workspace_id=${w} and campaign in(select id from campaigns where flow_id=${id} and workspace_id=${w}) and state='queued' and attempts=0`,
        );
        return true;
      }),
    schedule: async (
      id: string,
      revision: number,
      date: string,
      zone: string,
      expected: number,
      fingerprint: string,
    ) => {
      if (
        !campaignReady(w) ||
        !z.uuid().safeParse(id).success ||
        !Number.isSafeInteger(revision) ||
        !Number.isSafeInteger(expected) ||
        expected < 1 ||
        expected > 5000
      )
        return false;
      let start: Date;
      try {
        start = instant(date, zone);
      } catch {
        return false;
      }
      return run(async (tx, role) => {
        if (role === "member") return false;
        const [row] = (
          await tx.execute<Plan>(
            sql`select * from email_plans where workspace_id=${w} and id=${id} and revision=${revision} and scheduled is null and cancelled is null for update`,
          )
        ).rows;
        if (!row) return false;
        const { steps, settings } = emailPlan.parse(row);
        if (!steps.length) return false;
        let cohort: { id: string; email: string }[] | undefined;
        for (const step of steps) {
          const [letter] = (
            await tx.execute<{ id: string }>(
              sql`insert into campaigns(workspace_id,subject,body,settings,flow_id)values(${w},${step.subject},${step.body},${JSON.stringify(settings)}::jsonb,${id}) returning id`,
            )
          ).rows;
          const recipients = await queueCampaign(
            tx,
            w,
            letter.id,
            new Date(+start + step.day * 86400000),
            1,
            expected,
            fingerprint,
            cohort,
          );
          if (!recipients) throw new ScheduleConflict();
          cohort = recipients;
        }
        await tx.execute(
          sql`update email_plans set scheduled=${start.toISOString()},revision=revision+1 where workspace_id=${w} and id=${id}`,
        );
        return true;
      }).catch((e) => {
        if (e instanceof ScheduleConflict) return false;
        throw e;
      });
    },
  };
}
