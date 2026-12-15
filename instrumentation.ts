import type { Instrumentation } from "next";
import { category, digestOf, ignored } from "./lib/failures";

import { routeArea } from "./lib/route-area";
export const onRequestError: Instrumentation.onRequestError = (
  error,
  _request,
  context,
) => {
  try {
    if (ignored(error)) return;
    const area = routeArea(context.routePath);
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
