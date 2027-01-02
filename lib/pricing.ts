export const monthlyPlans = {
  STUDIO_MONTH: {
    brands: 1,
    credits: 300,
    automatic: false,
    name: "Studio",
    dollars: 99,
    audience: "Solo creators",
    description:
      "Find ideas in Trend Radar, turn them into reels and carousels, and plan your next week.",
  },
  PRO_MONTH: {
    brands: 5,
    credits: 1200,
    automatic: true,
    name: "Pro",
    dollars: 299,
    audience: "Content teams",
    description:
      "Build campaigns together, review drafts and use post performance to decide what to make next.",
  },
  ELITE_MONTH: {
    brands: 20,
    credits: 3000,
    automatic: true,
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

export function tierFor(key: string | null) {
  switch (key) {
    case "STUDIO_PASS":
    case "STUDIO_MONTH":
    case "STUDIO_YEAR":
      return monthlyPlans.STUDIO_MONTH;
    case "PRO_MONTH":
    case "PRO_YEAR":
      return monthlyPlans.PRO_MONTH;
    case "ELITE_MONTH":
    case "ELITE_YEAR":
      return monthlyPlans.ELITE_MONTH;
  }
}
