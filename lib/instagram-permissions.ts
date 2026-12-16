import { z } from "zod";
import { graphAccess } from "./instagram-assets";
import { reportFailure } from "./failures";

const grant = z.object({
  data: z.object({
    app_id: z.string(),
    is_valid: z.boolean(),
    scopes: z.array(z.string()).optional(),
    granular_scopes: z
      .array(
        z.object({
          scope: z.string(),
          target_ids: z.array(z.string()).optional(),
        }),
      )
      .default([]),
  }),
});
const capabilities = {
  insights: ["instagram_manage_insights", "instagram_business_manage_insights"],
  messages: ["instagram_manage_messages", "instagram_business_manage_messages"],
  comments: ["instagram_manage_comments", "instagram_business_manage_comments"],
  publishing: [
    "instagram_content_publish",
    "instagram_business_content_publish",
  ],
};
export type Capability = keyof typeof capabilities;
export type PermissionResult =
  | "unknown"
  | "limit"
  | "expired"
  | "direct"
  | Partial<Record<Capability, "listed" | "missing" | "unknown">>;

// A grant lists scopes, not proof of delivery or access to a particular metric.
// Never forward the grant, identifiers, provider errors or token to the browser.
export async function inspectPermissions(
  c: { client_id: string; secret: string; version: string },
  token: string,
  account: string,
  enabled: Capability[],
  send: typeof fetch = fetch,
): Promise<PermissionResult> {
  const access = graphAccess(token);
  if (access.account === "me") return "direct";
  if (
    access.account !== account ||
    !/^v\d+\.0$/.test(c.version) ||
    !/^\d+$/.test(c.client_id)
  )
    return "unknown";
  try {
    const res = await send(
      "https://graph.facebook.com/" + c.version + "/debug_token",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + c.client_id + "|" + c.secret },
        body: new URLSearchParams({ method: "GET", input_token: access.token }),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      },
    );
    if (res.status === 429) return "limit";
    if (!res.ok) throw Error("Grant unavailable");
    const { data } = grant.parse(await res.json());
    if (!data.is_valid || data.app_id !== c.client_id) return "expired";
    const result: Partial<
      Record<Capability, "listed" | "missing" | "unknown">
    > = {};
    for (const name of enabled) {
      const scopes = capabilities[name];
      const matches = data.granular_scopes.filter((g) =>
        scopes.includes(g.scope),
      );
      // Target IDs may identify a linked asset. Do not infer denial from an unfamiliar ID.
      result[name] = matches.length
        ? matches.some((g) => !g.target_ids || g.target_ids.includes(account))
          ? "listed"
          : "unknown"
        : !data.scopes
          ? "unknown"
          : data.scopes.some((s) => scopes.includes(s))
            ? "listed"
            : "missing";
    }
    return result;
  } catch (error) {
    reportFailure("instagram.diagnostics", error);
    return "unknown";
  }
}
