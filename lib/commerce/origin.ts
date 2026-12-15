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
