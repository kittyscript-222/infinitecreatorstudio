import { currentTraceId } from "../lib/trace";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { pool } from "../lib/db/scoped";
import { runDue, selected } from "../lib/db/worker";
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    stopping = true;
  });
async function run() {
  const tasks = selected(process.env.STUDIO_WORKERS);
  const once = process.argv.includes("--once");
  const env = { ...process.env };
  delete env.DIRECT_DATABASE_URL;
  async function loop(job: (typeof tasks)[number]) {
    while (!stopping) {
      try {
        await runDue(
          job,
          () =>
            new Promise<void>((resolve, reject) => {
              const [file, ...args] = job.args;
              const child = spawn(
                process.execPath,
                ["--import", "tsx", "scripts/" + file + ".ts", ...args],
                {
                  env: { ...env, STUDIO_JOB_TRACE: currentTraceId() },
                  stdio: "inherit",
                  timeout: 18 * 60000,
                  killSignal: "SIGKILL",
                },
              );
              child.on("error", reject);
              child.on("exit", (code) =>
                code === 0 ? resolve() : reject(Error("Worker failed")),
              );
            }),
        );
      } catch {
        console.error(job.name + " job deferred");
        if (once) process.exitCode = 1;
      }
      if (once || stopping) break;
      await sleep(5000);
    }
  }
  await Promise.all(tasks.map(loop));
}
run()
  .catch(() => {
    console.error("Check STUDIO_WORKERS and database configuration");
    process.exitCode = 1;
  })
  .finally(() => pool.end());
