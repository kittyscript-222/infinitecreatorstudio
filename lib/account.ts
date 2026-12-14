import { cache } from "react";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { requireWorkspace } from "./auth";
import { social } from "./db/social";
import { accountChoices, readChoice } from "./account-choice";

function key(user: string, id: string) {
  return (
    "ig-" +
    createHash("sha256")
      .update(user + ":" + id)
      .digest("hex")
      .slice(0, 24)
  );
}
export const currentAccount = cache(async () => {
  const { workspace: w, user } = await requireWorkspace();
  const rows = w.role === "member" ? [] : await social(user.id, w.id).list();
  const value = (await cookies()).get(key(user.id, w.id))?.value;
  return {
    ...accountChoices(w.role === "member" ? undefined : value, rows),
    rows,
  };
});
export async function remember(
  user: string,
  id: string,
  selected: string,
  handles?: string[],
) {
  const jar = await cookies(),
    name = key(user, id);
  const list = handles ?? readChoice(jar.get(name)?.value).handles;
  jar.set(name, [selected, ...list].join("|"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL?.startsWith("https"),
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}
