import { z } from "zod";
import { typefaces } from "./typefaces";
import { themes } from "./themes";

export const designSchema = z.object({
  name: z.string().trim().min(1).max(80),
  systemText: z.string().trim().min(1).max(6000),
  palette: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).length(3),
  fonts: z.enum(typefaces),
});
export type Design = z.infer<typeof designSchema>;

export function contrast([paper, ink]: string[]) {
  function luminance(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const n = parseInt(hex.slice(i, i + 2), 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  }
  const a = luminance(paper),
    b = luminance(ink);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Keep the storefront's independent theme menu unchanged.
export const templates = [
  ...themes,
  {
    name: "Midnight",
    fonts: "Sans",
    palette: ["#111627", "#f7f9ff", "#9baaff"],
    systemText:
      "Use a confident, concise voice. Set a short headline against dark space. Reserve the accent for a single key number or takeaway.",
  },
  {
    name: "Botanical",
    fonts: "Serif",
    palette: ["#e7efdf", "#163f30", "#63804a"],
    systemText:
      "Begin with a sensory detail. Pair a spacious headline with a short observation. Use a gentle, grounded voice and end with one practice to try.",
  },
  {
    name: "Signal",
    fonts: "Mono",
    palette: ["#17201c", "#eaffef", "#bcff48"],
    systemText:
      "Write like a field report. Lead with a question, number each step and use a bright marker for the answer. Keep examples precise.",
  },
  {
    name: "Rosewood",
    fonts: "Serif",
    palette: ["#ffe7e8", "#581735", "#b63461"],
    systemText:
      "Tell a personal story in short scenes. Open with a line of dialogue from the supplied material. Leave room for a single reflective question at the end.",
  },
  {
    name: "Cobalt",
    fonts: "Sans",
    palette: ["#243fbb", "#ffffff", "#81f3ed"],
    systemText:
      "Use punchy verbs and bold headlines of five words or fewer. Break a tutorial into simple actions. Finish with a clear invitation.",
  },
  {
    name: "Saffron",
    fonts: "Sans",
    palette: ["#ffdd83", "#342310", "#a43b10"],
    systemText:
      "Use an upbeat workshop voice. Pair a playful opening question with a practical demonstration. Keep each instruction to one sentence.",
  },
  {
    name: "Afterglow",
    fonts: "Serif",
    palette: ["#351f46", "#fff0de", "#ffa582"],
    systemText:
      "Open with a thoughtful statement and build a short essay. Use elegant section titles, warm imagery and a quiet closing thought.",
  },
].map((t) => designSchema.parse(t));
