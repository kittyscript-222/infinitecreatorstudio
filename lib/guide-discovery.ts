import { z } from "zod";
import { manualHandle } from "./account-choice";
import { graphAccess } from "./instagram-assets";

export const handles = z
  .array(z.string().max(31).transform(manualHandle).pipe(z.string().min(1)))
  .min(1)
  .max(10)
  .transform((list) => [...new Set(list)]);
const metric = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const media = z.object({
  permalink: z
    .url()
    .max(350)
    .refine((v) =>
      /^https:\/\/(www\.)?instagram\.com\/(p|reel|tv)\/[\w-]+\/?$/.test(v),
    ),
  caption: z.string().nullish(),
  media_type: z.string(),
  media_product_type: z.string().optional(),
  timestamp: z.string(),
  like_count: metric.nullish(),
  comments_count: metric.nullish(),
});
const result = z.object({
  business_discovery: z.object({
    username: z.string(),
    media: z.object({ data: z.array(z.unknown()).max(25) }).optional(),
  }),
});

export async function discoverCreators(
  raw: unknown,
  token: string,
  version: string,
  account: string,
  send: typeof fetch = fetch,
) {
  const names = handles.parse(raw),
    access = graphAccess(token);
  if (
    access.account === "me" ||
    access.account !== account ||
    !/^v\d+\.\d+$/.test(version)
  )
    return {
      error:
        "Business Discovery needs a Facebook-linked Instagram professional account. Import a spreadsheet instead.",
    };
  const signal = AbortSignal.timeout(18000);
  async function lookup(handle: string) {
    const url = new URL(access.origin + "/" + version + "/" + account);
    url.searchParams.set(
      "fields",
      `business_discovery.username(${handle}){username,media.limit(25){caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count}}`,
    );
    try {
      const res = await send(url.toString(), {
        headers: { Authorization: "Bearer " + access.token },
        cache: "no-store",
        redirect: "error",
        signal,
      });
      if (res.status === 429)
        return {
          handle,
          posts: [],
          error: "Meta rate limit. Try again later.",
        };
      if (!res.ok) throw Error();
      const profile = result.parse(await res.json()).business_discovery;
      if (profile.username.toLowerCase() !== handle) throw Error();
      const posts = (profile.media?.data ?? []).flatMap((row) => {
        const post = media.safeParse(row).data;
        if (!post) return [];
        return [
          {
            handle,
            url: post.permalink,
            date: post.timestamp.slice(0, 10),
            title: (post.caption ?? "")
              .trim()
              .replace(/\s+/g, " ")
              .slice(0, 220),
            format:
              post.media_product_type === "REELS"
                ? "Reel"
                : post.media_type === "CAROUSEL_ALBUM"
                  ? "Carousel"
                  : post.media_type === "VIDEO"
                    ? "Video"
                    : "Photo",
            likes: post.like_count ?? null,
            comments: post.comments_count ?? null,
          },
        ];
      });
      return {
        handle,
        posts,
        error: posts.length ? "" : "No public posts available.",
      };
    } catch {
      return {
        handle,
        posts: [],
        error:
          "Unavailable. Check the handle, professional account eligibility and Meta permissions.",
      };
    }
  }
  const results = [];
  for (let n = 0; n < names.length; n += 3)
    results.push(...(await Promise.all(names.slice(n, n + 3).map(lookup))));
  return { results };
}
