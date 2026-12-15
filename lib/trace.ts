import { AsyncLocalStorage } from "node:async_hooks";
import { category, ignored } from "./failures";
import { operations } from "./trace-operations";
type Operation = (typeof operations)[number];
type Scope = { id: string; failures: number };
const allowed = new Set<string>(operations);
// Shared across Next bundles. Only the server loads async_hooks.
const runtime = globalThis as typeof globalThis & {
  studioTrace?: AsyncLocalStorage<Scope>;
};
const storage = (runtime.studioTrace ??= new AsyncLocalStorage<Scope>());

export function currentTraceId() {
  return storage.getStore()?.id;
}
function start(operation: Operation) {
  const parent = storage.getStore();
  const inherited = operation.startsWith("worker.")
    ? process.env.STUDIO_JOB_TRACE
    : undefined;
  const parentId =
    parent?.id ??
    (inherited &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      inherited,
    )
      ? inherited
      : undefined);
  const scope = { id: crypto.randomUUID(), failures: 0 };
  const began = performance.now();
  function finish(result: unknown, thrown?: { error: unknown }) {
    try {
      if (!allowed.has(operation)) return;
      if (operation.startsWith("job.") && result === false && !thrown) return; // idle poll
      const status = result instanceof Response ? result.status : undefined;
      // Browser diagnostics already have their own bounded reporting and must not amplify spam.
      if (
        operation === "api.diagnostics.POST" &&
        !thrown &&
        (status ?? 500) < 500
      )
        return;
      let outcome = "returned";
      if (thrown)
        outcome = ignored(thrown.error)
          ? thrown.error instanceof Error && thrown.error.name === "AbortError"
            ? "cancelled"
            : "control_flow"
          : "failed";
      else if (operation.startsWith("worker.") && Number(process.exitCode))
        outcome = "failed";
      else if (status !== undefined)
        outcome =
          status >= 500
            ? "failed"
            : status >= 400
              ? "rejected"
              : status >= 300
                ? "redirected"
                : "served";
      else if (
        result &&
        typeof result === "object" &&
        (Object.getOwnPropertyDescriptor(result, "error")?.value ||
          Object.getOwnPropertyDescriptor(result, "ok")?.value === false)
      )
        outcome = "rejected";
      const durationMs = Math.max(0, Math.round(performance.now() - began));
      const line = JSON.stringify({
        event: "studio.operation",
        operation,
        traceId: scope.id,
        parentId,
        outcome,
        status,
        durationMs,
        failures: scope.failures,
        category:
          thrown && outcome === "failed" ? category(thrown.error) : undefined,
      });
      if (outcome === "failed") console.error(line);
      else if (scope.failures || outcome === "rejected" || durationMs >= 5000)
        console.warn(line);
      else console.info(line);
    } catch {
      /* Never inspect an error or a result at the expense of the original operation. */
    }
  }
  return { scope, finish };
}
export function trackSync<T>(operation: Operation, run: () => T): T {
  const { scope, finish } = start(operation);
  return storage.run(scope, () => {
    try {
      const result = run();
      finish(result);
      return result;
    } catch (error) {
      finish(undefined, { error });
      throw error;
    }
  });
}
export async function track<T>(
  operation: Operation,
  run: () => Promise<T>,
): Promise<T> {
  const { scope, finish } = start(operation);
  return storage.run(scope, async () => {
    try {
      const result = await run();
      finish(result);
      return result;
    } catch (error) {
      finish(undefined, { error });
      throw error;
    }
  });
}
export function jobOperation(name: string): Operation {
  const key = "job." + name;
  return allowed.has(key) ? (key as Operation) : "job.other";
}
