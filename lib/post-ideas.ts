import type { Draft } from "./ai/model";

export type PostIdea = {
  reasoning?: import("./story-vault").IdeaReason;
  title: string;
  detail: string;
  origin: string;
  topic: string;
  platform: Draft["platform"];
  mode: Draft["mode"];
  intent: Draft["intent"];
  link?: string;
  sourceId?: string;
  post?: string;
  starterId?: string;
  offerId?: string;
};

// The same outline supplies a ready-to-edit free draft and the factual
// material for a Claude request. Keep the four beats useful without visuals.
export const starters = [
  {
    id: "window",
    title: "Better phone videos with one window",
    detail:
      "Show the same shot from two angles so people can see how the light changes.",
    hooks: [
      "Try this before you buy a ring light.",
      "Which side of the window are you filming from?",
      "One window, two angles, completely different light.",
    ],
    beats: [
      "Film five seconds with the window behind you.",
      "Now turn around so the light falls on your face.",
      "For softer shadows, turn slightly toward the side.",
      "Compare the clips. Look at the detail around your eyes.",
    ],
    close: "Save this for the next time you film at home.",
  },
  {
    id: "feedback",
    title: "A better way to ask for feedback",
    detail:
      "Replace “What do you think?” with a question someone can answer in a sentence.",
    hooks: [
      "“Looks good” gives you very little to work with.",
      "Want more useful feedback on your drafts?",
      "Try one question before your next revision.",
    ],
    beats: [
      "Send someone the first two lines of your draft.",
      "Ask what they expect to learn by the end.",
      "Compare their answer with the point you wanted to make.",
      "If the two differ, move your clearest example up front.",
    ],
    close: "Send this to the person you trade drafts with.",
  },
  {
    id: "voice",
    title: "Make a stiff caption sound like you",
    detail:
      "Turn a voice memo into a first draft that keeps your natural phrasing.",
    hooks: [
      "Would you say that caption out loud?",
      "Write your first draft with the keyboard closed.",
      "Your next caption can start as a voice note.",
    ],
    beats: [
      "Pick a question someone asked you this week.",
      "Record the answer you would send a friend.",
      "Play it back and write down the clearest sentence.",
      "Keep the words you actually said. Cut the warm-up.",
    ],
    close: "Try it with one question from your inbox today.",
  },
  {
    id: "pricing",
    title: "How to compare two project quotes",
    detail:
      "Show how revision limits and handoff details affect a buying decision.",
    hooks: [
      "Two quotes can cover very different work.",
      "What does the cheaper quote leave out?",
      "Check these details before you sign a proposal.",
    ],
    beats: [
      "Put the deliverables side by side.",
      "Check how many revisions each quote includes.",
      "Ask which files you keep at the end.",
      "Compare the cost of the same finished project, including extras.",
    ],
    close: "Save these questions for your next project.",
  },
  {
    id: "proof",
    title: "Show the work behind a decision",
    detail:
      "Walk through a before-and-after example that explains your judgment.",
    hooks: [
      "A finished project hides a hundred small decisions.",
      "Which version would you have picked?",
      "Show the draft you almost chose.",
    ],
    beats: [
      "Put an early draft next to the finished version.",
      "Choose one detail that changed between the two.",
      "Explain what the reader needed at that moment.",
      "For example, a shorter headline can make room for a clearer photo.",
    ],
    close: "What detail would you point out in your own work?",
  },
  {
    id: "brief",
    title: "Three questions for a clearer project brief",
    detail: "Give clients a simple checklist for a more focused kickoff call.",
    hooks: [
      "Start your next kickoff with three questions.",
      "What would make this project worth doing?",
      "A useful brief fits on a single page.",
    ],
    beats: [
      "Who needs to use the finished work?",
      "What should they be able to do with it?",
      "How will we know it helped?",
      "Write down the answers and agree on one way to measure progress.",
    ],
    close: "Bring these questions to your next planning call.",
  },
  {
    id: "process",
    title: "What I check before I share a draft",
    detail: "Take someone behind the scenes of your final review.",
    hooks: [
      "What do you check before you hit publish?",
      "Try reading your draft with the sound off.",
      "A last look can save a second edit.",
    ],
    beats: [
      "Read just the opening. Is the subject clear?",
      "Cover the caption and look at the first frame.",
      "Find one sentence you could replace with an example.",
      "Finish by checking what you ask the reader to do.",
    ],
    close: "Which check would you add?",
  },
  {
    id: "example",
    title: "Turn a vague promise into a useful example",
    detail: "Rewrite one line so a reader can picture exactly what they get.",
    hooks: [
      "Can you picture what ‘save time’ looks like?",
      "Show me the five minutes I get back.",
      "A small example beats a big promise.",
    ],
    beats: [
      "Start with a phrase like ‘save time’.",
      "Pick a task someone repeats every morning.",
      "Show the step they can skip with your approach.",
      "For example, one saved reply replaces typing directions from scratch.",
    ],
    close: "Try it on the first sentence of your bio.",
  },
  {
    id: "boundary",
    title: "A boundary that makes projects run smoothly",
    detail:
      "Explain the reasoning behind a policy that clients see in your process.",
    hooks: [
      "Who gets the final say on a draft?",
      "Five reviewers can give five different answers.",
      "Agree on this before the first review.",
    ],
    beats: [
      "Name one person to collect feedback.",
      "Give everyone the same version to review.",
      "Ask the group to resolve conflicting requests together.",
      "Use the final list to plan the next revision.",
    ],
    close: "How does your team handle conflicting notes?",
  },
];

export const starterIdeas: PostIdea[] = starters.map(
  ({ id, title, detail, beats }) => ({
    title,
    detail,
    origin: "Studio pick",
    topic: [title, ...beats].join("\n"),
    starterId: id,
    platform: "Instagram",
    intent: ["voice", "proof", "process", "boundary"].includes(id)
      ? "Brand"
      : "Grow",
    mode: "Teach",
  }),
);

// Use only topics explicitly saved as content pillars. Never turn private
// Brand Brain notes or customer interviews into proposed public copy.
export function pillarIdeas(
  pillars: string[] | null,
  story = false,
): PostIdea[] {
  const topics = (pillars ?? [])
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 80);
  return Array.from(new Set(topics))
    .slice(0, 6)
    .map((topic, i) => {
      if (story) {
        const title =
          [
            "A decision to make about ",
            "Two ways to approach ",
            "Behind the scenes of ",
          ][i % 3] + topic;
        const detail =
          "Show two paths you considered, the tradeoff that mattered and the choice you made.";
        return {
          title,
          detail,
          topic: title + "\n" + detail,
          mode: "Story",
          intent: "Brand",
          platform: "Instagram",
          origin: "Your topics",
        };
      }
      const [title, detail] = [
        [
          "A first step toward " + topic,
          "Walk a beginner through one small action and how to check their progress.",
        ],
        [
          "Where people get stuck with " + topic,
          "Show a common obstacle and one practical way to get past it.",
        ],
        [
          "A checklist for " + topic,
          "Give your reader a short checklist they can try this week.",
        ],
      ][i % 3];
      return {
        title,
        detail,
        topic: title + "\n" + detail,
        intent: "Grow",
        origin: "Your topics",
        platform: "Instagram",
        mode: "Teach",
      };
    });
}

// Fixed prompts keep message text and customer identifiers out of drafts.
export function audienceIdeas(
  counts:
    | {
        price: number;
        timing: number;
        fit: number;
        failed?: number;
        trust?: number;
        help?: number;
        positiveComments?: number;
        confusedComments?: number;
      }
    | undefined,
): PostIdea[] {
  if (!counts) return [];
  const questions = [
    [
      counts.failed ?? 0,
      "What if you tried this and it didn’t work?",
      "Show one obstacle and the smallest change worth testing before repeating the process.",
    ],
    [
      counts.trust ?? 0,
      "What should you check before paying?",
      "Explain what buyers can verify independently. Use approved evidence and state the limits.",
    ],
    [
      counts.help ?? 0,
      "Where should you start?",
      "Show the first action on screen. Pause to show what a finished first step looks like.",
    ],
    [
      counts.confusedComments ?? 0,
      "Which step needs a clearer example?",
      "Comments contain phrases about confusion. Show a worked example without assuming which part was unclear.",
    ],
    [
      counts.positiveComments ?? 0,
      "What comes after the first small win?",
      "Comments contain appreciation phrases. Demonstrate a next step without quoting a commenter.",
    ],
    [
      counts.price,
      "What’s included in the price?",
      "Break down what a buyer receives, name one extra cost if applicable, and explain how to compare two quotes.",
    ],
    [
      counts.timing,
      "How long does it take to get started?",
      "Show the first three steps, who owns each one and what can change the timeline. Use a timeframe you can verify.",
    ],
    [
      counts.fit,
      "Is this a good fit for a beginner?",
      "Contrast two starting points. Give one example of who would benefit and one situation where a different option makes sense.",
    ],
  ] as const;
  return questions
    .filter(([n]) => n >= 3)
    .sort(([a], [b]) => b - a)
    .map(([n, title, brief]) => ({
      title,
      topic: title + "\n" + brief,
      platform: "Instagram",
      mode: "Teach",
      intent: "Brand",
      origin: "Inbox questions",
      detail:
        n + " conversations mentioned this topic in the last 30 days. " + brief,
    }));
}
