import { track, jobOperation } from "../trace";
import { pool } from "./scoped";
import { randomUUID } from "node:crypto";
export const jobs = [
  { name: "agents", args: ["agents"], seconds: 15 },
  { name: "mail", args: ["mail"], seconds: 60 },
  { name: "publish", args: ["publish"], seconds: 60 },
  { name: "audience", args: ["lifecycle"], seconds: 300 },
  { name: "domains", args: ["domains"], seconds: 600 },
  { name: "insights", args: ["agents", "--sync"], seconds: 900 },
  { name: "refresh", args: ["refresh"], seconds: 3600 },
  { name: "handoff", args: ["lifecycle", "--followup"], seconds: 3600 },
  { name: "retention", args: ["lifecycle", "--retention"], seconds: 86400 },
];
export function selected(input = "") {
  const names = new Set(
    input
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
  );
  if (!names.size || [...names].some((n) => !jobs.some((j) => j.name === n)))
    throw Error("Choose known worker names");
  return jobs.filter((j) => names.has(j.name));
}
export async function runDue(
  job: (typeof jobs)[number],
  execute: () => Promise<void>,
) {
  return track(jobOperation(job.name), async () => {
    const lease = randomUUID();
    const claimed = await pool.query(
      `
 insert into worker_schedule(task,lease,started,expires,due) values($1,$2,now(),now()+interval '20 minutes',now()+$3*interval '1 second')
 on conflict(task) do update set lease=excluded.lease,started=excluded.started,expires=excluded.expires,due=excluded.due,
 failures=worker_schedule.failures+case when worker_schedule.lease is null then 0 else 1 end
 where worker_schedule.due<=now() and (worker_schedule.lease is null or worker_schedule.expires<=now())`,
      [job.name, lease, job.seconds],
    );
    if (!claimed.rowCount) return false;
    let ok = false;
    let recorded = false;
    try {
      await execute();
      ok = true;
    } finally {
      const result = await pool.query(
        `update worker_schedule set lease=null,expires=null,completed=now(),
 failures=case when $3 then 0 else failures+1 end,
 due=case when $3 then due else now()+least($4::int,30*power(2,least(failures,6)))*interval '1 second' end
 where task=$1 and lease=$2 and expires>now()`,
        [job.name, lease, ok, job.seconds],
      );
      recorded = result.rowCount === 1;
    }
    // A stale worker must never acknowledge a job after its lease has lapsed.
    if (!recorded) throw Error("Worker lease lost before completion");
    return true;
  });
}
export async function workerStatus() {
  return (
    await pool.query<{
      task: string;
      started: Date;
      completed: Date | null;
      failures: number;
      status: string;
    }>(`
 select task,started,completed,failures,case when expires<=now() then 'Lease expired' when lease is not null then 'Running'
 when due<now()-interval '2 minutes' then 'Overdue' when failures>0 then 'Retry pending' else 'Last run succeeded' end as status
 from worker_schedule order by task`)
  ).rows;
}

export function schedulerHealthy(
  tasks: readonly { name: string }[],
  rows: readonly { task: string; status: string; failures: number }[],
) {
  return (
    tasks.length > 0 &&
    tasks.every(({ name }) => {
      const row = rows.find((r) => r.task === name);
      return (
        row &&
        row.failures < 3 &&
        ["Running", "Last run succeeded", "Retry pending"].includes(row.status)
      );
    })
  );
}
