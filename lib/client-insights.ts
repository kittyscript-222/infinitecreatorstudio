const topics = [
  [
    "Price",
    /\b(costs?|pricing|prices?|budget|afford|expensive|how much|payment)\b/i,
  ],
  [
    "Timing",
    /\b(when|schedule|availability|available|how long|start date|timeline)\b/i,
  ],
  [
    "Fit",
    /\b(for me|beginner|experience|requirements?|suitable|fit|eligible)\b/i,
  ],
] as const;

export function handoff(
  thread: ReadonlyArray<{ state: string; body: string; sent: Date }>,
) {
  const inbound = thread.filter((m) => m.state === "inbound");
  const latest = inbound.reduce<Date | undefined>(
    (a, b) => (!a || b.sent > a ? b.sent : a),
    undefined,
  );
  return {
    latest: latest?.toISOString().slice(0, 16).replace("T", " "),
    questions: inbound.filter((m) => m.body.includes("?")).length,
    themes: topics.flatMap(([label, re]) => {
      const count = inbound.filter((m) => re.test(m.body)).length;
      return count ? [label + " × " + count] : [];
    }),
  };
}

export function engagementChange(
  current: { average: number; count: number },
  previous: { average: number; count: number },
) {
  if (Math.min(current.count, previous.count) < 3)
    return "A comparison needs at least three measured posts in each 30-day period.";
  const diff = Number((current.average - previous.average).toFixed(1));
  return (
    "Previous 30 days · " +
    previous.count +
    " posts · " +
    previous.average.toFixed(1) +
    "% engagement · " +
    (diff > 0 ? "+" : "") +
    diff.toFixed(1) +
    " percentage points this period."
  );
}
