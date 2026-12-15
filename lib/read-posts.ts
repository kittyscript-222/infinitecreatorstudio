import { UserError } from "./user-error";
import { parse } from "csv-parse/browser/esm/sync";
import { Temporal } from "@js-temporal/polyfill";
import {
  eligibleAccount,
  importRow,
  recordKey,
  type ImportRow,
} from "./post-import";

const names = {
  title: ["hook", "title", "description", "caption", "post caption"],
  published: ["published", "published at", "publish time", "published time"],
  platform: ["platform", "network"],
  format: ["format", "post type", "media type"],
  handle: ["account username", "username"],
  postId: ["post id", "media id"],
  reach: ["reach", "accounts reached"],
  likes: ["likes", "like count"],
  comments: ["comments", "comments count"],
  saves: ["saves", "saved"],
  shares: ["shares"],
};
const metrics = ["reach", "likes", "comments", "saves", "shares"] as const;
const normalize = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[_\s]+/g, " ");
const formats: Record<string, string> = {
  reel: "Reel",
  reels: "Reel",
  carousel: "Carousel",
  "carousel album": "Carousel",
  photo: "Photo",
  image: "Photo",
  story: "Story",
  stories: "Story",
  video: "Video",
  short: "Video",
  shorts: "Video",
};
function timestamp(value: string, zone: string) {
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: +(.+))?$/);
  const iso = us
    ? us[3] +
      "-" +
      us[1].padStart(2, "0") +
      "-" +
      us[2].padStart(2, "0") +
      "T" +
      (us[4] || "00:00")
    : value.replace(" ", "T");
  if (
    !/^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/.test(
      iso,
    )
  )
    throw new UserError("date");
  const instant = /(Z|[+-]\d\d:?\d\d)$/.test(iso)
    ? Temporal.Instant.from(iso)
    : Temporal.PlainDateTime.from(iso)
        .toZonedDateTime(zone, { disambiguation: "reject" })
        .toInstant();
  return new Date(instant.epochMilliseconds).toISOString();
}
export function readPosts(text: string, zone: string, account?: string) {
  if (text.length > 524288 || text.includes("\0"))
    throw new UserError("Choose a UTF-8 CSV under 512 KB.");
  let records: string[][];
  try {
    records = parse(text, {
      bom: true,
      skip_empty_lines: true,
      max_record_size: 32768,
      to: 202,
    });
  } catch {
    throw new UserError(
      "Check for missing columns or unclosed quotes in your CSV.",
    );
  }
  if (records.length < 2 || records.length > 201)
    throw new UserError("Include a header and 1 to 200 posts per file.");
  const headers = records[0].map(normalize);
  const index = new Map<keyof typeof names, number>();
  for (const key of Object.keys(names) as (keyof typeof names)[]) {
    const hits = headers.flatMap((header, i) =>
      names[key].includes(header) ? [i] : [],
    );
    if (hits.length > 1)
      throw new UserError(
        "More than one column matches " + key + ". Keep just one.",
      );
    if (hits.length) index.set(key, hits[0]);
  }
  const missing = (
    ["title", "published", "format", ...metrics] as const
  ).filter((k) => !index.has(k));
  if (missing.length)
    throw new UserError("Missing columns — " + missing.join(", ") + ".");
  const rows: ImportRow[] = [],
    errors: string[] = [];
  const seen = new Set<string>();
  for (const [i, record] of records.entries()) {
    if (i === 0) continue;
    const value = (k: keyof typeof names) =>
      record[index.get(k) ?? -1]?.trim() || "";
    const issue = (msg: string) => errors.push("Row " + (i + 1) + " · " + msg);
    let published;
    try {
      published = timestamp(value("published"), zone);
    } catch {
      issue("Check date, time and time zone.");
      continue;
    }
    const channel = normalize(value("platform"));
    const network = channel || "instagram";
    const format = normalize(value("format")).replace(/^(instagram |ig )/, "");
    const postId = value("postId").replace(/^'/, "") || undefined;
    const title =
      value("title").split(/\r?\n/)[0].slice(0, 160) ||
      (postId ? "Post " + postId : "");
    const counts = Object.fromEntries(
      metrics.map((k) => {
        const s = value(k);
        return [
          k,
          /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)
            ? Number(s.replaceAll(",", ""))
            : undefined,
        ];
      }),
    );
    const result = importRow.safeParse({
      ...counts,
      title,
      published,
      postId,
      handle: normalize(value("handle")).replace(/^@/, "") || undefined,
      platform:
        network === "instagram"
          ? "Instagram"
          : network === "tiktok"
            ? "TikTok"
            : network === "youtube"
              ? "YouTube"
              : null,
      format: Object.hasOwn(formats, format) ? formats[format] : null,
    });
    if (!result.success) {
      issue(
        "Check " + result.error.issues.map((i) => i.path[0]).join(", ") + ".",
      );
      continue;
    }
    if (!eligibleAccount(result.data, account)) {
      issue("Different account or platform.");
      continue;
    }
    const key = recordKey(result.data);
    if (seen.has(key)) {
      issue("Duplicate post in this file.");
      continue;
    }
    seen.add(key);
    rows.push(result.data);
  }
  return { rows, errors };
}
