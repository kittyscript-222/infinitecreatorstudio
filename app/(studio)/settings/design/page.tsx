import { designSchema } from "@/lib/design";
import { configured } from "@/lib/ai/provider";
import { designs } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import Designer from "./designer";
export default async function Design() {
  const s = await context();
  const [current, recent] = await Promise.all([
    s.design(),
    s.run((tx) =>
      tx
        .select()
        .from(designs)
        .where(eq(designs.workspaceId, s.id))
        .orderBy(desc(designs.createdAt))
        .limit(20),
    ),
  ]);
  return (
    <Shell active="/settings/design">
      <div className="eyebrow">Setup · The look</div>
      <h1>How your content looks</h1>
      <p>
        Choose a template, then describe your changes or edit it by hand. Save
        to apply the design to new workspace drafts.
      </p>
      <Designer
        key={s.id}
        id={s.id}
        ai={configured()}
        current={current ? designSchema.parse(current) : null}
        recent={recent.map((r) => designSchema.parse(r))}
      />
    </Shell>
  );
}
