import sharp from "sharp";
import { z } from "zod";
import { ranking, rankingSchema, momentPrompt } from "./reel-moments";
const stride = 480 * 144 * 4;
export const momentLimit = 4 + 32000 + 8 * stride;
export function parseMoments(body: Buffer | null) {
  if (!body || body.length < 4) return;
  const size = body.readUInt32LE(),
    pixels = body.subarray(4 + size),
    rows = pixels.length / stride;
  if (size > 32000 || !Number.isInteger(rows) || rows < 2 || rows > 8) return;
  try {
    const text = z
      .array(z.string().max(900))
      .length(rows)
      .parse(JSON.parse(body.toString("utf8", 4, 4 + size)));
    return { text, pixels, rows };
  } catch {
    return;
  }
}
export async function rankMoments(
  sheet: NonNullable<ReturnType<typeof parseMoments>>,
  key: string,
  send = fetch,
) {
  const jpeg = await sharp(sheet.pixels, {
    raw: { width: 480, height: 144 * sheet.rows, channels: 4 },
  })
    .jpeg()
    .toBuffer();
  const response = await send("https://api.anthropic.com/v1/messages", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(40000),
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.REEL_SCENE_MODEL?.trim() || "claude-sonnet-4-6",
      max_tokens: 1800,
      system: momentPrompt,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/jpeg",
                data: jpeg.toString("base64"),
              },
            },
            { type: "text", text: JSON.stringify(sheet.text) },
          ],
        },
      ],
      tool_choice: {
        type: "tool",
        name: "rank_reels",
        disable_parallel_tool_use: true,
      },
      tools: [
        {
          name: "rank_reels",
          description: "Rank the supplied clips",
          input_schema: rankingSchema,
        },
      ],
    }),
  });
  if (!response.ok) throw Error("Ranking unavailable");
  const result = z
    .object({
      stop_reason: z.literal("tool_use"),
      content: z.tuple([
        z.object({
          type: z.literal("tool_use"),
          name: z.literal("rank_reels"),
          input: z.unknown(),
        }),
      ]),
    })
    .parse(await response.json());
  return ranking(result.content[0].input, sheet.rows);
}
