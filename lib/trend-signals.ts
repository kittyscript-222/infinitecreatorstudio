import { z } from "zod";
import { reportFailure } from "./failures";
import { reactions } from "./measurements";
import type { Post } from "./week";
const counter = z
  .string()
  .regex(/^\d{1,15}$/)
  .transform(Number);
const video = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  snippet: z.object({
    title: z.string().min(1).max(250),
    channelTitle: z.string().max(180),
    publishedAt: z.iso.datetime(),
  }),
  statistics: z.object({
    viewCount: counter,
    likeCount: counter.optional(),
    commentCount: counter.optional(),
  }),
});
export function youtubeRows(input: unknown) {
  return z
    .object({ items: z.array(z.unknown()).max(50) })
    .parse(input)
    .items.flatMap((item) => {
      const result = video.safeParse(item);
      if (!result.success) return [];
      const { id, snippet, statistics } = result.data;
      return [{ id, ...snippet, ...statistics }];
    });
}
export async function trendingVideos() {
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key) return;
  try {
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=US&maxResults=25",
      {
        headers: { "X-Goog-Api-Key": key },
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(4500),
      },
    );
    if (!response.ok) throw Error("Popular videos unavailable");
    return youtubeRows(await response.json());
  } catch (error) {
    reportFailure("radar.youtube", error);
    return [];
  }
}
export function leaders<T extends Post>(posts: T[], now = Date.now()) {
  return posts
    .filter(
      (p) =>
        p.published.getTime() <= now &&
        p.published.getTime() >= now - 30 * 86400000 &&
        p.reach > 0,
    )
    .map((p) => ({ ...p, interactions: reactions(p) }))
    .sort((a, b) => b.interactions - a.interactions || b.reach - a.reach);
}
export function safePostLink(url: string | null) {
  if (!url) return;
  try {
    const u = new URL(url);
    if (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      /^(?:[a-z0-9-]+\.)*(instagram\.com|youtube\.com|youtu\.be|tiktok\.com)$/.test(
        u.hostname,
      )
    )
      return u.href;
  } catch {
    return;
  }
}
