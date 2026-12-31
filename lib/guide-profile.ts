import { z } from "zod";
import { customerInput } from "./customers";
import { guideFields, guideFormats } from "./guide-fields";

// Stable Guide question IDs. Keep these separate from the short notes shared with the writer.
const answer = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(1200)
    .refine((v) => !!v.trim() && !v.includes("\u0000")),
  kind: z.enum(["observed", "idea"]),
});
export const guideProfile = z
  .strictObject({
    version: z.literal(1),
    fields: z.record(z.string().regex(/^(0|[1-9]\d?)$/), answer),
    avatar: z
      .strictObject({
        name: z.string().min(1).max(80),
        stage: customerInput.shape.answers.shape.stage,
      })
      .optional(),
    product: z
      .strictObject({
        format: z
          .int()
          .min(0)
          .max(guideFormats.length - 1),
        title: z.string().min(1).max(100),
        outcome: z.string().min(1).max(260),
      })
      .optional(),
  })
  .refine(
    ({ fields, product }) =>
      [0, 4, 8, 12, 16, 20, 21, 24].every((i) => fields[i]) &&
      (!fields[7] || fields[7].kind === "observed") &&
      (!product || [25, 28, 29, 30, 31].every((i) => fields[i])) &&
      Object.entries(fields).every(
        ([k, v]) =>
          +k < guideFields.length && (+k < 28 || v.text.length <= 300),
      ),
  );
export type GuideProfile = z.infer<typeof guideProfile>;
