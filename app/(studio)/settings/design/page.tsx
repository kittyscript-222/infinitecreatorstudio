import Shell from "@/app/shell";
import { context } from "@/lib/context";
import Designer from "./designer";
export default async function Design() {
  const s = await context();
  return (
    <Shell active="/settings/design">
      <div className="eyebrow">Setup · The look</div>
      <h1>How your content looks</h1>
      <p>
        Choose a starting point, adjust your type and colors, then save the
        rules for new drafts.
      </p>
      <Designer id={s.id} current={await s.design()} />
    </Shell>
  );
}
