import { reactions } from "./measurements";
import type { Post } from "./week";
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
      /^(?:[a-z0-9-]+\.)*(instagram\.com|tiktok\.com)$/.test(u.hostname)
    )
      return u.href;
  } catch {
    return;
  }
}
