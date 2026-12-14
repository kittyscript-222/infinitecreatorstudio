import Link from "next/link";
import { kitFor } from "@/lib/kit";
import { currentAccount } from "@/lib/account";
import { designSchema } from "@/lib/design";
import { configured } from "@/lib/ai/provider";
import { designs } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import Designer from "./designer";
export default async function Design() {
  const s = await context();
  const active = (await currentAccount()).active;
  const [{ design, kit, revision, fallback }, recent] = await Promise.all([
    kitFor(s.id, active?.id),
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
      <Link href="/customers" className="blue">
        Customer profiles →
      </Link>
      <p>
        {active
          ? "Save a look and writing preferences for @" +
            active.handle +
            ". Choose All accounts to edit the workspace default."
          : "Choose a template and customize it for new workspace drafts. Select a profile in My studio for account-specific settings."}
      </p>
      <Designer
        key={s.id + (active?.id ?? "")}
        account={active?.id}
        initialRevision={revision}
        reader={kit?.reader ?? ""}
        voice={kit?.voice ?? ""}
        fallback={fallback}
        customized={!!kit}
        id={s.id}
        ai={configured()}
        current={design}
        recent={recent.map((r) => designSchema.parse(r))}
      />
    </Shell>
  );
}
