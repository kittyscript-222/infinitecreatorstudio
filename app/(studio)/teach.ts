"use server";
import { z } from "zod";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { content } from "@/lib/db/content";
import { intelligence } from "@/lib/db/intelligence";
import { quality } from "@/lib/db/quality";
import { writingRules } from "@/lib/writing-rules";
import { describe, opinion, choices } from "@/lib/creator-taste";
import { track } from "@/lib/trace";
import { reportFailure } from "@/lib/failures";
import { revalidatePath } from "next/cache";
const schema = z.object({
  workspace: z.uuid(),
  account: z.string().max(64).optional(),
  piece: z.uuid(),
  version: z.number().int().positive(),
  choice: z.enum([
    ...choices,
    "Never use this phrase",
    "Forget this rating",
    "Clear profile ratings",
  ]),
  phrase: z.string().trim().max(80).optional(),
});
export async function teach(input: z.input<typeof schema>) {
  return track("action.editor.teach", async () => {
    const data = schema.safeParse(input);
    if (!data.success) return "Check the draft and phrase length.";
    const { workspace, account, piece, version, choice, phrase } = data.data;
    const s = await context(workspace);
    if (s.role === "member" || (await currentAccount()).active?.id !== account)
      return "Profile changed. Reload this draft.";
    try {
      const db = content(s.userId, s.id);
      const item = await db.item(piece);
      if (
        !item ||
        item.data.brandId !== account ||
        item.version !== version ||
        !["reel", "carousel"].includes(item.kind)
      )
        return "Save the current draft and reload before teaching.";
      const conflict = "Another edit was saved. Reload and try again.";
      if (choice === "Never use this phrase") {
        const store = quality(s.userId, s.id, account);
        const policy = await store.read();
        const rules = writingRules.safeParse({
          ...policy.rules,
          banned: [...new Set([...policy.rules.banned, phrase])],
        });
        if (!rules.success)
          return "Enter a phrase of 1–80 characters with a letter or digit. A profile can have 30 blocked phrases.";
        if (!(await store.save(rules.data, policy.revision))) return conflict;
        revalidatePath("/director");
        revalidatePath("/carousels", "layout");
        revalidatePath("/reels", "layout");
        return "Blocked for this profile. Manage phrases in Content Director.";
      }
      const store = intelligence(s.userId, s.id, account).taste;
      const current = await store.read();
      const rows = (current.value ?? []).filter((row) => row.piece !== piece);
      if (choice === "Clear profile ratings") rows.length = 0;
      else if (choice !== "Forget this rating") {
        if (item.data.avatarId)
          return "Rate a draft without a customer profile to keep audience preferences separate.";
        if (choice === "Remember this edit" && version < 2)
          return "Edit and save this draft first.";
        const traits = describe(item.data);
        let removed;
        if (choice === "Remember this edit") {
          const previous = (await db.versions(piece)).find(
            (row) =>
              row.version < version &&
              JSON.stringify(row.data.lines) !==
                JSON.stringify(item.data.lines),
          );
          if (!previous)
            return "Save a wording change in the script or slides first.";
          removed = describe(previous.data).filter((t) => !traits.includes(t));
        }
        rows.unshift(
          opinion.parse({
            piece,
            version,
            kind: item.kind,
            at: new Date().toISOString(),
            choice,
            traits,
            removed,
          }),
        );
      }
      if (!(await store.save(rows.slice(0, 60), current.revision)))
        return conflict;
      revalidatePath("/director");
      return choice === "Forget this rating" ||
        choice === "Clear profile ratings"
        ? "Ratings updated."
        : "Recorded for this profile. One vote per draft.";
    } catch (error) {
      reportFailure("editor.teach", error);
      return "Couldn’t confirm the save. Reload before trying again.";
    }
  });
}
