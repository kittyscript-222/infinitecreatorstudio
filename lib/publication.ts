import { graphAccess } from "./instagram-assets";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { config } from "./instagram";
export const enabled = () =>
  !!(
    config() &&
    process.env.INSTAGRAM_PUBLISH === "true" &&
    (process.env.MEDIA_SIGNING_KEY?.length ?? 0) >= 32
  );
const ticket = z.object({
  id: z.uuid(),
  lease: z.uuid(),
  workspace: z.uuid(),
  actor: z.uuid(),
  index: z.number().int().min(0).max(9),
  expires: z.number().int(),
});
const signature = (token: string, key: string) =>
  createHmac("sha256", key).update(token).digest("base64url");
export function signMedia(data: z.infer<typeof ticket>, key: string) {
  const token = Buffer.from(JSON.stringify(data)).toString("base64url");
  return token + "." + signature(token, key);
}
export function verifyMedia(value: string, key: string) {
  if (!key || value.length > 1024) return;
  const [token, sig, extra] = value.split(".");
  if (extra !== undefined || !token || !sig) return;
  const expected = Buffer.from(signature(token, key));
  if (
    expected.length !== Buffer.byteLength(sig) ||
    !timingSafeEqual(expected, Buffer.from(sig))
  )
    return;
  try {
    const data = ticket.parse(
      JSON.parse(Buffer.from(token, "base64url").toString()),
    );
    if (data.expires > Date.now()) return data;
  } catch {
    return;
  }
}
const identifier = z.object({ id: z.string().regex(/^\d+$/) });
export async function publishCarousel(
  options: {
    version: string;
    account: string;
    token: string;
    caption: string;
    urls: string[];
    reel?: boolean;
    beforePublish: () => Promise<boolean>;
    active: () => Promise<boolean>;
  },
  send: typeof fetch = fetch,
  sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms)),
) {
  const { version, account, token, caption, urls } = options;
  if (options.reel ? urls.length !== 1 : urls.length < 2 || urls.length > 10)
    throw Error("Invalid carousel");
  const base = graphAccess(token).origin + "/" + version + "/";
  const deadline = Date.now() + (options.reel ? 660000 : 480000);
  async function graph(path: string, body?: Record<string, string>) {
    if (Date.now() > deadline) throw Error("Timed out");
    const res = await send(base + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + graphAccess(token).token },
      body: body ? new URLSearchParams(body) : undefined,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw Error("Graph request failed");
    return res.json();
  }
  const children = [];
  for (const url of options.reel ? [] : urls) {
    if (!(await options.active())) throw Error("Cancelled");
    children.push(
      identifier.parse(
        await graph(account + "/media", {
          image_url: url,
          is_carousel_item: "true",
        }),
      ).id,
    );
  }
  if (!(await options.active())) throw Error("Cancelled");
  const parent = options.reel
    ? identifier.parse(
        await graph(account + "/media", {
          media_type: "REELS",
          video_url: urls[0],
          share_to_feed: "true",
          caption,
        }),
      )
    : identifier.parse(
        await graph(account + "/media", {
          media_type: "CAROUSEL",
          children: children.join(","),
          caption,
        }),
      );
  for (let i = 0; i < (options.reel ? 120 : 60); i++) {
    if (!(await options.active())) throw Error("Cancelled");
    const status = z
      .object({ status_code: z.string() })
      .parse(await graph(parent.id + "?fields=status_code")).status_code;
    if (status === "FINISHED") {
      if (!(await options.beforePublish())) throw Error("Cancelled");
      return identifier.parse(
        await graph(account + "/media_publish", { creation_id: parent.id }),
      ).id;
    }
    if (status !== "IN_PROGRESS") throw Error("Provider rejected media");
    await sleep(5000);
  }
  throw Error("Timed out");
}
