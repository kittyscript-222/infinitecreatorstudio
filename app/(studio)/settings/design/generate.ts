"use server";
import { track } from "@/lib/trace";

import { reportFailure } from "@/lib/failures";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { context } from "@/lib/context";
import { designSchema, type Design } from "@/lib/design";
import { content } from "@/lib/db/content";
import { configured } from "@/lib/ai/provider";
import { generateDesign } from "@/lib/ai/design";
import { designs } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

export async function vary(
  id: string,
  key: string,
  base: unknown,
  prompt: string,
): Promise<{ design: Design } | { error: string; pending?: boolean }> {
  return track("action.settings.design.generate.vary", async () => {
    const s = await context(z.uuid().parse(id));
    if (!configured())
      return {
        error:
          "Claude is unavailable. You can still customize any template manually.",
      };
    const input = z
      .object({
        key: z.uuid(),
        base: designSchema,
        prompt: z.string().trim().min(1).max(800),
      })
      .safeParse({ key, base, prompt });
    if (!input.success)
      return { error: "Check your style name, layout guidance and prompt." };
    const ledger = content(s.userId, s.id);
    const reserved = await ledger.reserve(key, "design", true);
    if ("error" in reserved)
      return { error: reserved.error!, pending: reserved.pending };
    if ("result" in reserved) {
      const [row] = await s.run((tx) =>
        tx
          .select()
          .from(designs)
          .where(
            and(
              eq(designs.workspaceId, s.id),
              eq(designs.id, reserved.result!),
            ),
          ),
      );
      return { design: designSchema.parse(row) };
    }
    let design;
    try {
      design = await generateDesign(input.data.base, input.data.prompt);
      await ledger.finishDesign(key, design);
    } catch (failure) {
      reportFailure("design.generate", failure);
      await ledger.finish(key);
      return {
        error:
          "Couldn’t generate a readable variation. Your credit was returned. Try a different prompt.",
      };
    }
    revalidatePath("/settings/design");
    return { design };
  });
}
