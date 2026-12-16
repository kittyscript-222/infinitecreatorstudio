export const monthlyPlans = {
  STUDIO_MONTH: {
    name: "Studio",
    dollars: 99,
    audience: "Solo creators",
    description:
      "Find ideas in Trend Radar, turn them into reels and carousels, and plan your next week.",
  },
  PRO_MONTH: {
    name: "Pro",
    dollars: 299,
    audience: "Content teams",
    description:
      "Build campaigns together, review drafts and use post performance to decide what to make next.",
  },
  ELITE_MONTH: {
    name: "Elite Agency",
    dollars: 599,
    audience: "Multi-client agencies",
    description:
      "Track weekly targets across profiles, flag pending approvals and export a 30-day calendar for each client.",
  },
} as const;
export function monthlyLabel(key: keyof typeof monthlyPlans) {
  const plan = monthlyPlans[key];
  return plan.name + " · $" + plan.dollars + " monthly";
}
