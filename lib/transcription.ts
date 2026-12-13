import { z } from "zod";
export function wav(pcm: Uint8Array) {
  const data = new Uint8Array(44 + pcm.length),
    v = new DataView(data.buffer);
  const write = (s: string, i: number) =>
    data.set(new TextEncoder().encode(s), i);
  write("RIFF", 0);
  v.setUint32(4, 36 + pcm.length, true);
  write("WAVEfmt ", 8);
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  write("data", 36);
  v.setUint32(40, pcm.length, true);
  data.set(pcm, 44);
  return data;
}
const schema = z.object({
  words: z
    .array(
      z.object({
        word: z.string().trim().min(1).max(100),
        start: z.number().nonnegative(),
        end: z.number().nonnegative(),
      }),
    )
    .max(1000),
});
export async function transcribe(
  pcm: Uint8Array,
  key: string,
  send: typeof fetch = fetch,
) {
  const form = new FormData();
  form.set("model", "whisper-1");
  form.set("response_format", "verbose_json");
  form.set("timestamp_granularities[]", "word");
  form.set("file", new Blob([wav(pcm)], { type: "audio/wav" }), "audio.wav");
  const res = await send("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key },
    body: form,
    signal: AbortSignal.timeout(50000),
    redirect: "error",
  });
  if (!res.ok) throw Error("Transcription failed");
  const { words } = schema.parse(await res.json());
  return words
    .filter((w) => w.end > w.start && w.start < pcm.length / 32000)
    .sort((a, b) => a.start - b.start);
}
