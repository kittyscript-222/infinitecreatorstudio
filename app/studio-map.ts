// The same destinations power the rail, tool finder and contextual shortcuts.
export const studioGroups = [
  ["Today", ["overview", "director"]],
  ["Discover", ["trends", "ideas"]],
  ["Create", ["week", "carousels", "scripts", "reels", "library", "content"]],
  ["Publish", ["planner", "review"]],
  [
    "Grow",
    [
      "agents",
      "pipeline",
      "campaigns",
      "audience",
      "automations",
      "offers",
      "store",
    ],
  ],
  ["Analytics", ["performance"]],
  [
    "Settings",
    [
      "agency",
      "instagram",
      "postingGoals",
      "onboarding",
      "design",
      "customers",
      "team",
      "billing",
    ],
  ],
] as const;
type Key = (typeof studioGroups)[number][1][number];
type Entry = [string, string, string, Key[], boolean?];
// Name, destination, task description, related destinations, restricted to managers.
const tools: Record<Key, Entry> = {
  overview: [
    "Overview",
    "/overview",
    "Resume a draft, check deadlines and see what needs your attention.",
    ["week", "review", "planner"],
  ],
  director: [
    "Content Director",
    "/director",
    "See what to post next, review your week and draft a post with three hooks.",
    ["performance", "week", "onboarding"],
    true,
  ],
  week: [
    "Create my week",
    "/week",
    "Plan a week or a 30-day campaign, review drafts and export copy for six channels.",
    ["trends", "content", "planner"],
  ],
  trends: [
    "Trend Radar",
    "/trends",
    "Find a format, select a hook and save it to Idea Bank or start a carousel.",
    ["ideas", "carousels"],
  ],
  ideas: [
    "Idea Bank",
    "/ideas",
    "Filter saved hooks by goal. Turn a favorite into a carousel or reel script.",
    ["trends", "carousels", "reels"],
  ],
  carousels: [
    "Carousels",
    "/carousels",
    "Type or dictate your idea, choose a slide count and edit the deck before exporting PNGs.",
    ["ideas", "design", "library"],
  ],
  scripts: [
    "Reel scripts",
    "/reel-scripts",
    "Write a reel script, revisit saved scripts and rehearse with the teleprompter.",
    ["ideas", "content", "planner"],
  ],
  reels: [
    "Reel Studio",
    "/reels",
    "Upload video for a quick cut or write a script to rehearse with the teleprompter.",
    ["ideas", "content", "planner"],
  ],
  library: [
    "Image Library",
    "/library",
    "Organize background photos in folders. In the carousel editor, refresh photos to use them.",
    ["carousels", "design"],
  ],
  content: [
    "Content library",
    "/content",
    "Search drafts, compare versions and submit a saved post for feedback.",
    ["review", "planner"],
  ],
  review: [
    "Review queue",
    "/review",
    "Check the saved version and request changes or approve it. Plan a date separately.",
    ["content", "planner"],
  ],
  planner: [
    "Planner",
    "/planner",
    "Choose a post and date for your calendar. Planning alone leaves publishing to you.",
    ["content", "review", "performance"],
  ],
  performance: [
    "Performance",
    "/performance",
    "Rank posts, compare engagement by reach and use your strongest opening for a new idea.",
    ["ideas", "week", "instagram"],
  ],
  agents: [
    "Conversations",
    "/agents",
    "Practice a DM or comment reply, then review inbox messages and move leads through the pipeline.",
    ["pipeline", "offers", "automations"],
    true,
  ],
  pipeline: [
    "Pipeline",
    "/pipeline",
    "Track leads by stage. Open a conversation to add notes, change its stage or take over.",
    ["agents", "offers"],
    true,
  ],
  audience: [
    "Audience",
    "/audience",
    "Record email consent and manage subscriber status before preparing a newsletter.",
    ["campaigns", "store"],
    true,
  ],
  campaigns: [
    "Email campaigns",
    "/audience/campaigns",
    "Draft a newsletter and review recipients before scheduling delivery.",
    ["audience", "store"],
    true,
  ],
  offers: [
    "Offers",
    "/offers",
    "Define a product or service, set its price and use it in sales posts and replies.",
    ["store", "carousels", "automations"],
  ],
  store: [
    "Store",
    "/store",
    "Customize your storefront and attach PDFs to paid offers. Check checkout readiness before sharing.",
    ["offers", "audience"],
    true,
  ],
  automations: [
    "Automations",
    "/automations",
    "Configure reply hours, keywords and handoffs. Try a practice conversation before enabling replies.",
    ["agents", "offers"],
    true,
  ],
  instagram: [
    "Instagram",
    "/settings/instagram",
    "Add a manual profile or connect a professional account for supported Meta features.",
    ["onboarding", "performance", "agents"],
    true,
  ],
  postingGoals: [
    "Posting goals",
    "/settings/posting-goals",
    "Set daily and weekly posting targets and track progress in Content Director.",
    ["director", "planner", "onboarding"],
    true,
  ],
  onboarding: [
    "Train your voice",
    "/onboarding",
    "Describe your reader and import writing samples to personalize AI drafts.",
    ["design", "offers", "week"],
  ],
  customers: [
    "Customer profiles",
    "/customers",
    "Capture customer language and objections, then choose a reader for each offer and post.",
    ["offers", "carousels", "week"],
  ],
  design: [
    "Design system",
    "/settings/design",
    "Customize a template, generate a variation and save your colors and fonts for future drafts.",
    ["carousels", "library"],
  ],
  team: [
    "Team",
    "/team",
    "Invite collaborators or join a workspace. Review shared drafts together.",
    ["review", "content"],
  ],
  agency: [
    "Agency desk",
    "/agency",
    "Track client deadlines, approvals and weekly production targets across profiles.",
    ["week", "review", "billing"],
    true,
  ],
  billing: [
    "Plan",
    "/billing",
    "Check credit usage, subscription availability and workspace preferences.",
    ["overview", "team"],
  ],
};
export function studioMap(member: boolean) {
  return studioGroups.flatMap(([group, keys]) =>
    keys.flatMap((key) => {
      const [name, href, description, related, restricted] = tools[key];
      return member && restricted
        ? []
        : [
            {
              group,
              name,
              href,
              description,
              related: related
                .filter((k) => !member || !tools[k][4])
                .map((k) => tools[k][1]),
            },
          ];
    }),
  );
}

const aliases: Record<string, string> = {
  "/overview": "home today priorities dashboard",
  "/trends": "discover research trends",
  "/ideas": "saved ideas saved posts",
  "/content": "my content gallery versions drafts history repurpose",
  "/carousels": "slides deck voice dictation microphone png story stories 9:16",
  "/reel-scripts": "create reel script write teleprompter talking head",
  "/reels": "video clips edit captions subtitles trim",
  "/customers":
    "customer avatar persona ideal customer profile objections audience",
  "/settings/design": "brand kit branding templates colors palette fonts",
  "/planner": "calendar schedule date time",
  "/agents": "inbox messages dms comments",
  "/billing": "credits subscription billing affiliate referrals commissions",
  "/performance": "analytics metrics insights",
  "/onboarding": "brand voice training",
  "/settings/posting-goals":
    "frequency cadence posts per day weekly daily targets",

  "/audience/campaigns": "newsletter email",
  "/settings/instagram": "connect instagram profile meta",
};
export function findTools(all: ReturnType<typeof studioMap>, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  if (!words[0]) return all;
  const matches = (value: string) =>
    words.every((word) => value.toLowerCase().includes(word));
  const priority = (tool: (typeof all)[number]) =>
    matches(tool.name)
      ? 2
      : matches(tool.name + " " + (aliases[tool.href] ?? ""))
        ? 1
        : 0;
  return all
    .filter((t) =>
      matches(
        [t.name, aliases[t.href], t.description, t.group, t.href].join(" "),
      ),
    )
    .sort((a, b) => priority(b) - priority(a));
}
