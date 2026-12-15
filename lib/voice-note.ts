import { createHmac } from "node:crypto";
import { config } from "./instagram";
import { signMedia, verifyMedia } from "./publication";

// Accept only the mono MPEG-1 Layer III stream produced by the Studio encoder.
export function validNote(bytes: Uint8Array) {
  if (bytes.length > 600000) return false;
  let frames = 0,
    offset = 0;
  while (offset < bytes.length) {
    const [a, b, c, d] = bytes.subarray(offset, offset + 4);
    if (a !== 255 || b !== 251 || (c & 252) !== 80 || (d & 192) !== 192)
      return false;
    offset += Math.floor((144 * 64000) / 44100) + ((c >> 1) & 1);
    frames++;
  }
  return offset === bytes.length && frames >= 10 && frames * 1152 <= 61 * 44100;
}
function signingKey() {
  const c = config();
  if (!c) throw Error("Instagram is unavailable");
  return createHmac("sha256", c.key)
    .update("studio.instagram.audio.v1")
    .digest("hex");
}
export function noteUrl(
  actor: string,
  workspace: string,
  id: string,
  offer: string,
) {
  const ticket = signMedia(
    {
      actor,
      workspace,
      id,
      lease: offer,
      index: 0,
      expires: Date.now() + 15 * 60000,
    },
    signingKey(),
  );
  return process.env.APP_URL + "/api/publish/media/voice/" + ticket + ".mp3";
}
export function verifyNote(token: string) {
  if (!config() || !token.endsWith(".mp3")) return;
  return verifyMedia(token.slice(0, -4), signingKey());
}
