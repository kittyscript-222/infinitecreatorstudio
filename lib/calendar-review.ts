type Row = {
  title: string;
  id: string;
  platform: string;
  intent: string;
  review: string;
};
export function calendarReview<T extends Row>(
  groups: [string, T[]][],
  length: number,
  goal: number,
) {
  const weeks = Array.from({ length: Math.ceil(length / 7) }, (_, i) => ({
    first: i * 7 + 1,
    last: Math.min(length, i * 7 + 7),
    count: 0,
    target: Math.ceil((goal * Math.min(7, length - i * 7)) / 7),
  }));
  const seen = new Map<string, T>(),
    repeats: T[] = [];
  const mix = new Map<string, number>();
  let review = 0;
  for (const [day, posts] of groups) {
    const week = weeks[Math.floor((Number(day.slice(-2)) - 1) / 7)];
    for (const p of posts) {
      if (week) week.count++;
      if (p.review !== "approved") review++;
      mix.set(p.intent, (mix.get(p.intent) ?? 0) + 1);
      const key = p.title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .split(" ")
        .slice(0, 6)
        .join(" ");
      if (key.length < 12) continue;
      const scoped = p.platform + ":" + key;
      if (seen.has(scoped)) repeats.push(p);
      seen.set(scoped, p);
    }
  }
  return { weeks, review, repeats, mix };
}

// Suggest empty future dates spread away from visible bookings, respecting partial weeks.
export function openDates(
  groups: [string, Row[]][],
  month: string,
  today: string,
  length: number,
  goal: number,
) {
  const { weeks } = calendarReview(groups, length, goal);
  const used = new Set(
    groups
      .filter(([, posts]) => posts.length)
      .map(([key]) => Number(key.slice(-2))),
  );
  const key = (day: number) => month + "-" + String(day).padStart(2, "0");
  const open: number[] = [];
  for (const week of weeks) {
    for (let remaining = week.target - week.count; remaining > 0; remaining--) {
      let best = 0,
        score = -1;
      for (let d = week.first; d <= week.last; d++) {
        if (used.has(d) || key(d) <= today) continue;
        const distance = Math.min(
          d,
          length + 1 - d,
          ...Array.from(used, (x) => Math.abs(x - d)),
        );
        if (distance > score) {
          best = d;
          score = distance;
        }
      }
      if (!best) break;
      used.add(best);
      open.push(best);
    }
  }
  return open.sort((a, b) => a - b).map(key);
}
