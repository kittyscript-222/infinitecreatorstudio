export const focuses = [
  "opening",
  "likes",
  "comments",
  "saves",
  "shares",
] as const;
export type Focus = (typeof focuses)[number];
export const experiments: Record<Focus, string> = {
  opening:
    "Keep the format and topic. Change only the opening line and compare engagement at a similar reach.",
  likes:
    "Lead with the payoff in the first line. Keep the topic and format the same and compare likes.",
  comments:
    "Close with one specific question people can answer from experience. Compare comment rates.",
  saves:
    "Turn the takeaway into a short checklist people can come back to. Compare saves.",
  shares:
    "Try an opening that names someone who would find the post useful. Compare shares.",
};
