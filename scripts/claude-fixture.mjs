import { writeFile } from "node:fs/promises";
// Installed only in the disposable editor rehearsal. No real API calls.
if (
  !["http://127.0.0.1:3192", "http://127.0.0.1:3193"].includes(
    process.env.APP_URL,
  ) ||
  process.env.ANTHROPIC_API_KEY !== "browser-test-only"
)
  throw Error("Local browser fixture only");
const native = globalThis.fetch;
let calls = 0;
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  if (new URL(req.url).origin === process.env.APP_URL) return native(req);
  if (
    req.url === "https://api.resend.com/emails" &&
    req.headers.get("authorization") === "Bearer browser-test-only"
  ) {
    await writeFile("mail.json", await req.text(), { mode: 0o600 });
    return Response.json({ id: "fixture" });
  }
  if (
    req.url !== "https://api.anthropic.com/v1/messages" ||
    req.headers.get("x-api-key") !== "browser-test-only"
  )
    throw Error("External request blocked");
  const body = await req.json();
  const data = JSON.parse(body.messages[0].content);
  if (
    data.kind === "trend" &&
    ["Film lighting", "Window lighting"].includes(data.topic) &&
    data.platform === "TikTok" &&
    !data.context
  ) {
    const next =
      data.topic === "Window lighting" &&
      body.system.includes("This is a repeat search");
    return Response.json({
      content: [
        {
          type: "web_search_tool_result",
          content: [{ url: "https://example.org/light" }],
        },
        {
          type: "text",
          text: JSON.stringify(
            next
              ? {
                  lines: [
                    "Try bouncing the light",
                    "Use a white wall",
                    "Fill in the shadows",
                  ],
                  angle: "Show the difference before and after.",
                  caption: "Test a reflector against a white wall.",
                  variants: ["Bouncing light", "White wall", "Fill light"],
                }
              : {
                  lines: [
                    "Try one window",
                    "Turn off the overhead light",
                    "Move the camera closer",
                  ],
                  angle: "A visual comparison.",
                  caption: "Compare these two lighting setups.",
                  variants: ["Window light", "Side light", "Daylight"],
                },
          ),
        },
      ],
    });
  }
  if (
    data.kind === "reel" &&
    data.count === 5 &&
    data.topic.startsWith("Better phone videos with one window")
  ) {
    const lines = [
      "One window can change the whole shot.",
      "Face the window.",
      "Turn slightly to the side.",
      "Compare the shadows around your eyes.",
      "Save this for your next take.",
    ];
    return Response.json({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            lines,
            caption: lines.join("\n\n"),
            angle: "A quick lighting demonstration.",
            variants: [
              lines[0],
              "Where is the light hitting your face?",
              "Try turning your chair before moving your camera.",
            ],
          }),
        },
      ],
    });
  }
  if (data.kind === "design" && data.base.name === "Botanical") {
    const palette =
      data.prompt === "Low contrast"
        ? ["#eeeeee", "#ffffff", "#123456"]
        : ["#101838", "#fffdee", "#dcac44"];
    return Response.json({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            ...data.base,
            name: "Evening garden",
            palette,
          }),
        },
      ],
    });
  }
  if (
    data.context?.edit &&
    (data.context.brand.voiceSummary !== "A direct friendly voice" ||
      data.context.brand.audienceName !== "Studio photographers" ||
      data.context.outline.lines[0] !== "Watch how the shadows change")
  )
    throw Error("Missing kit or draft context");
  if (++calls !== 1 || data.kind !== "carousel" || data.count !== 7)
    throw Error("Unexpected generation");
  const copy = {
    lines: [
      "Film the first take",
      "Say it once",
      "Choose a topic",
      "Pause for a beat",
      "Keep the frame steady",
      "Read the line",
      "Save this for later",
    ],
    caption: "First caption",
    angle: "Writing practice",
    variants: ["Take one", "A short script", "One more take"],
  };
  return Response.json({
    content: [{ type: "text", text: JSON.stringify(copy) }],
  });
};
