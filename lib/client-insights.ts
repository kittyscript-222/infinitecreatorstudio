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

// Only return saved guidance. No message text is copied to a draft or external provider.
export function objectionMatches(
  thread: ReadonlyArray<{ state: string; body: string; sent: Date }>,
  profiles: ReadonlyArray<{
    name: string;
    answers: { objections: { concern: string; answer: string }[] };
  }>,
) {
  const messages = thread
    .filter((m) => m.state === "inbound")
    .sort((a, b) => +b.sent - +a.sent)
    .slice(0, 3);
  const tokens = (text: string) =>
    new Set(
      (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
        (w) =>
          w.length >= 4 &&
          !/^(what|when|have|that|this|with|your|will|from|about|could|would|does|there|want|make|need|they|some|just|like|more|know)$/.test(
            w,
          ),
      ),
    );
  const samples = messages.map((m) => tokens(m.body));
  return profiles
    .flatMap((p) =>
      p.answers.objections.map((o) => {
        const words = [...tokens(o.concern)];
        const score = Math.max(
          0,
          ...samples.map((s) => words.filter((w) => s.has(w)).length),
        );
        return { ...o, name: p.name, score };
      }),
    )
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}
