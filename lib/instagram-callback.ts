import { reportFailure } from "./failures";
import { z } from "zod";

const subscriptions = z.object({
  data: z.array(
    z.object({
      object: z.string(),
      active: z.boolean().optional(),
      callback_url: z.string().optional(),
      fields: z
        .array(z.union([z.string(), z.object({ name: z.string() })]))
        .optional(),
    }),
  ),
  paging: z.object({ next: z.string().optional() }).optional(),
});

// App-level routing and account-level subscribed_apps are independent.
// Only fixed labels leave this check. Callback URLs may contain secrets.
export async function callbackStatus(
  origin: string,
  id: string,
  version: string,
  secret: string,
  send: typeof fetch = fetch,
) {
  if (!/^\d{1,40}$/.test(id) || !/^v\d+\.0$/.test(version) || !secret)
    return "unavailable";
  try {
    const response = await send(
      "https://graph.facebook.com/" + version + "/" + id + "/subscriptions",
      {
        headers: { Authorization: "Bearer " + id + "|" + secret },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) return "unavailable";
    const result = subscriptions.parse(await response.json());
    const entries = result.data.filter((row) => row.object === "instagram");
    if (!entries.length && !result.paging?.next) return "missing";
    if (entries.length !== 1) return "unconfirmed";
    const row = entries[0];
    if (row.active === false) return "inactive";
    if (!row.callback_url) return "unconfirmed";
    if (row.callback_url !== origin + "/api/webhooks/instagram")
      return "different callback";
    if (!row.fields) return "matching callback fields unknown";
    const fields = row.fields.map((f) => (typeof f === "string" ? f : f.name));
    if (!fields.includes("messages"))
      return fields.includes("comments") ? "missing messages" : "missing both";
    if (!fields.includes("comments")) return "missing comments";
    return row.active
      ? "active matching both"
      : "matching both activity unknown";
  } catch (error) {
    reportFailure("instagram.diagnostics", error);
    return "unavailable";
  }
}
