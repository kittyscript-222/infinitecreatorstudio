import { operations } from "./failure-events";
type Operation = (typeof operations)[number];
const categories = [
  "timeout",
  "connection",
  "storage",
  "permission",
  "validation",
  "unexpected",
] as const;
type Category = (typeof categories)[number];
const oneOf = <T extends readonly string[]>(
  values: T,
  value: unknown,
): value is T[number] => typeof value === "string" && values.includes(value);
export function category(error: unknown): Category {
  try {
    if (error instanceof Error) {
      switch (error.name) {
        case "TimeoutError":
          return "timeout";
        case "NetworkError":
          return "connection";
        case "QuotaExceededError":
          return "storage";
        case "NotAllowedError":
        case "SecurityError":
          return "permission";
        case "ZodError":
        case "SyntaxError":
          return "validation";
      }
    }
  } catch {
    /* Untrusted thrown objects may have throwing accessors. */
  }
  return "unexpected";
}
export function ignored(error: unknown) {
  try {
    if (!(error instanceof Error)) return false;
    if (error.name === "AbortError") return true;
    const digest = "digest" in error ? error.digest : undefined;
    return (
      typeof digest === "string" &&
      /^(NEXT_REDIRECT;|NEXT_HTTP_ERROR_FALLBACK;|NEXT_NOT_FOUND$|DYNAMIC_SERVER_USAGE$)/.test(
        digest,
      )
    );
  } catch {
    return false;
  }
}
export function digestOf(error: unknown) {
  try {
    if (
      error instanceof Error &&
      "digest" in error &&
      typeof error.digest === "string" &&
      /^\d{1,12}$/.test(error.digest)
    )
      return error.digest;
  } catch {
    /* No trusted digest. */
  }
}
export type BrowserReport = {
  operation: Operation;
  category: Category;
  reference: string;
};
export function validReport(data: unknown): data is BrowserReport {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    Object.keys(data).length !== 3
  )
    return false;
  const value = data as BrowserReport;
  return (
    oneOf(operations, value.operation) &&
    oneOf(categories, value.category) &&
    typeof value.reference === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
      value.reference,
    )
  );
}
// Never serialize thrown values, paths, form data, request headers or provider responses.
export function logReport(source: "server" | "browser", report: BrowserReport) {
  try {
    if (!validReport(report)) return;
    const { operation, category, reference } = report;
    const scope =
      typeof window === "undefined"
        ? (
            globalThis as typeof globalThis & {
              studioTrace?: {
                getStore(): { id: string; failures: number } | undefined;
              };
            }
          ).studioTrace?.getStore()
        : undefined;
    if (scope && source === "server") scope.failures++;
    console.error(
      JSON.stringify({
        event: "studio.failure",
        traceId: scope?.id,
        source,
        operation,
        category,
        reference,
      }),
    );
  } catch {
    /* Logging must never interfere with recovery. */
  }
}
async function sendReport(report: BrowserReport) {
  try {
    // No cookies or referrer. Failed reporting must not start another error cycle.
    const response = await fetch("/api/diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      body: JSON.stringify(report),
    });
    if (response.ok) return;
  } catch {
    /* Offline or blocked. Never retry recursively. */
  }
  logReport("browser", report);
}
const references: { at: number; report: BrowserReport }[] = [];
export function recentFailures() {
  return references
    .filter((r) => Date.now() - r.at < 15 * 60 * 1000)
    .map((r) => r.report);
}
const recent = new Map<string, number>();
export function reportFailure(operation: Operation, error: unknown) {
  try {
    if (ignored(error)) return;
    const report = {
      operation,
      category: category(error),
      reference: crypto.randomUUID(),
    };
    if (!validReport(report)) return;
    if (typeof window === "undefined") logReport("server", report);
    else {
      const key = operation + "." + report.category;
      const now = Date.now();
      if (now - (recent.get(key) ?? 0) < 30000) return;
      recent.set(key, now);
      references.unshift({ at: now, report });
      references.splice(3);
      // Public creation tools are local-only, even when editing fails.
      if (
        /^\/(editor|carousel|prompter)(?:\/|$)/.test(window.location.pathname)
      ) {
        logReport("browser", report);
        return report.reference;
      }
      void sendReport(report);
    }
    return report.reference;
  } catch {
    return;
  }
}
export function withReference(text: string, reference: string | undefined) {
  return reference ? text + " Support reference · " + reference : text;
}
