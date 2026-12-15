import type { Instrumentation } from "next";
import { category, digestOf, ignored } from "./lib/failures";

const areas = [
  "api",
  "overview",
  "week",
  "editor",
  "reels",
  "carousels",
  "performance",
  "planner",
  "trends",
  "ideas",
  "content",
  "onboarding",
  "settings",
  "agents",
  "library",
  "billing",
  "login",
  "ops",
  "store",
  "customers",
  "automations",
  "offers",
  "audience",
  "pipeline",
  "review",
  "team",
  "join",
  "s",
  "domain",
];
export const onRequestError: Instrumentation.onRequestError = (
  error,
  _request,
  context,
) => {
  try {
    if (ignored(error)) return;
    const first = context.routePath
      .split("/")
      .find((s) => s && !s.startsWith("("));
    const area = areas.find((s) => s === first) ?? "other";
    const operation =
      ["action", "route", "render", "middleware"].find(
        (x) => x === context.routeType,
      ) ?? "request";
    console.error(
      JSON.stringify({
        event: "studio.request_failed",
        area,
        operation,
        reference: digestOf(error) ?? crypto.randomUUID(),
        category: category(error),
      }),
    );
  } catch {
    /* Diagnostics must not change the framework response. */
  }
};
