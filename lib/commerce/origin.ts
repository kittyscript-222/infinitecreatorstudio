import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { proof } from "./mail";

export function storeOrigin(workspace: string, post: string) {
  return post + "." + proof("store-origin", workspace, post);
}
export function readOrigin(workspace: string, ref: unknown) {
  if (typeof ref !== "string" || ref.length !== 80) return null;
  const post = ref.slice(0, 36);
  if (!z.uuid().safeParse(post).success) return null;
  const expected = Buffer.from(storeOrigin(workspace, post)),
    actual = Buffer.from(ref);
  return expected.length === actual.length && timingSafeEqual(expected, actual)
    ? post
    : null;
}

export function readNewsletter(w: string, ref: unknown) {
  if (
    typeof ref !== "string" ||
    ref.length !== 80 ||
    Buffer.byteLength(ref) !== 80
  )
    return;
  const id = ref.slice(0, 36);
  if (!z.uuid().safeParse(id).success) return;
  for (const variant of ["A", "B"]) {
    const actual = id + "." + proof("newsletter-" + variant, w, id);
    if (timingSafeEqual(Buffer.from(ref), Buffer.from(actual)))
      return { id, variant };
  }
}
