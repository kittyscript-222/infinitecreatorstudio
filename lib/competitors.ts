import { youtubeRows } from "./trend-signals";
import { z } from "zod";
import { observation } from "./intelligence";
export async function youtubeBreakout(handle: string, send = fetch) {
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key || !/^@?[a-zA-Z0-9._-]{3,30}$/.test(handle)) return;
  const signal = AbortSignal.timeout(10000);
  async function load(resource: string, params: Record<string, string>) {
    const response = await send(
      "https://www.googleapis.com/youtube/v3/" +
        resource +
        "?" +
        new URLSearchParams(params),
      {
        headers: { "X-Goog-Api-Key": key! },
        redirect: "error",
        cache: "no-store",
        signal,
      },
    );
    if (!response.ok) throw Error("YouTube unavailable");
    return response.json();
  }
  const channels = await load("channels", {
    part: "contentDetails",
    forHandle: handle,
  });
  const list = z
    .string()
    .regex(/^[\w-]{10,64}$/)
    .safeParse(channels?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads);
  if (!list.success) return;
  const items = await load("playlistItems", {
    part: "contentDetails",
    playlistId: list.data,
    maxResults: "12",
  });
  const ids = z
    .array(
      z.object({
        contentDetails: z.object({ videoId: z.string().regex(/^[\w-]{11}$/) }),
      }),
    )
    .min(5)
    .max(12)
    .safeParse(items?.items);
  if (!ids.success) return;
  const videos = youtubeRows(
    await load("videos", {
      part: "snippet,statistics",
      id: ids.data.map((i) => i.contentDetails.videoId).join(","),
    }),
  ).sort((a, b) => b.viewCount - a.viewCount);
  if (videos.length < 5) return;
  const median = Math.round(
    (videos[Math.floor(videos.length / 2)].viewCount +
      videos[Math.floor((videos.length - 1) / 2)].viewCount) /
      2,
  );
  if (!median) return;
  const top = videos[0];
  return observation.parse({
    creator: top.channelTitle.slice(0, 64),
    network: "YouTube",
    views: top.viewCount,
    baseline: median,
    title: top.title.slice(0, 140),
    url: "https://www.youtube.com/watch?v=" + top.id,
  });
}
