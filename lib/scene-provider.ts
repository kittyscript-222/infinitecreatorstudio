import sharp from "sharp";
import { z } from "zod";
import { decisions, sceneInstruction } from "./rough-cut";

const rowBytes = 480 * 144 * 4;
export const sheetLimit = 4 + 5000 + 10 * rowBytes;

// Accept only fixed-width pixel rows. No client-controlled URLs or encoded media.
export function parseSheet(body: Buffer | null) {
  if (!body || body.length < 4) return;
  const size = body.readUInt32LE();
  const pixels = body.subarray(4 + size);
  const rows = pixels.length / rowBytes;
  if (size > 5000 || !Number.isInteger(rows) || rows < 1 || rows > 10) return;
  try {
    const lines = z
      .array(z.string().trim().min(1).max(240))
      .length(5)
      .parse(JSON.parse(body.toString("utf8", 4, 4 + size)));
    return { pixels, rows, lines };
  } catch {
    return;
  }
}

export async function matchSheet(
  sheet: NonNullable<ReturnType<typeof parseSheet>>,
  key: string,
  send = fetch,
) {
  const jpeg = await sharp(sheet.pixels, {
    raw: { width: 480, height: 144 * sheet.rows, channels: 4 },
  })
    .jpeg()
    .toBuffer();
  const response = await send("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(40000),
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      max_completion_tokens: 512,
      messages: [
        { role: "system", content: sceneInstruction },
        {
          role: "user",
          content: [
            { type: "text", text: JSON.stringify(sheet.lines) },
            {
              type: "image_url",
              image_url: {
                url: "data:image/jpeg;base64," + jpeg.toString("base64"),
              },
            },
          ],
        },
      ],
    }),
  });
  if (!response.ok) throw Error("Scene matching unavailable");
  const text = (await response.json()).choices[0].message.content;
  const choices = decisions(
    JSON.parse(
      text
        .trim()
        .replace(/^\x60{3}(?:json)?\s*/, "")
        .replace(/\x60{3}$/, ""),
    ),
    sheet.rows * 3,
    5,
  );
  if (!choices) throw Error("Invalid scene decisions");
  return choices;
}
