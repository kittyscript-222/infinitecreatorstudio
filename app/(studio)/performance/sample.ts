import { rankPosts } from "@/lib/performance";

// Display-only examples. IDs deliberately cannot be used as database keys.
const examples = [
  ["A quieter way to plan your week", 1600, 51, 8, 18, 7],
  ["Inside the first client call", 2320, 91, 11, 14, 13],
  ["A week in my studio", 1750, 56, 4, 7, 3],
  ["What I ask before I send a proposal", 4320, 232, 27, 88, 35],
  ["Three things I stopped doing on Mondays", 2950, 163, 7, 16, 17],
  ["My workshop packing list", 2020, 64, 7, 27, 17],
  ["What makes an idea worth keeping?", 2800, 140, 56, 44, 27],
  ["The last five minutes of a client call", 3600, 144, 20, 31, 19],
  ["A walkthrough of my Monday setup", 3090, 182, 14, 41, 33],
  ["How I collect real questions from clients", 4680, 305, 19, 80, 53],
  ["The story behind the first draft", 3300, 173, 26, 33, 19],
  ["Three questions I ask before I hit record", 5400, 340, 64, 204, 91],
] as const;
export function examplePosts() {
  const { ranked } = rankPosts(
    examples.map(([title, reach, likes, comments, saves, shares], i) => ({
      id: "example-" + i,
      title,
      reach,
      likes,
      comments,
      saves,
      shares,
      platform: "Instagram",
      published: new Date(Date.UTC(2026, 4, 1 + 2 * i)),
      format: i % 2 ? "Carousel" : "Reel",
    })),
  );
  return ranked.map(({ post, rank, score, engagement }) => ({
    ...post,
    published: post.published.toISOString(),
    channel: post.platform + " · " + post.format,
    rank,
    score,
    engagement,
  }));
}
