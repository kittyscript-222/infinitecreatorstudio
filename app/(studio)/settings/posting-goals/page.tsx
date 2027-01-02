import Link from "next/link";
import { redirect } from "next/navigation";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { workspacePage } from "@/lib/site-metadata";
import GoalEditor from "./editor";
export const metadata = workspacePage("Posting goals");
export default async function Goals() {
  const studio = await context();
  if (studio.role === "member") redirect("/overview");
  return (
    <Shell active="/settings/posting-goals">
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <div className="eyebrow">Settings</div>
        <h1>Posting goals</h1>
        <p>
          Choose how often you want to publish. Switch profiles in My studio to
          set separate goals for each account. All accounts tracks your combined
          total.
        </p>
        <GoalEditor studio={studio} />
        <Link className="blue" href="/director#lab">
          See progress in Content Director →
        </Link>
      </div>
    </Shell>
  );
}
