import { currentAccount } from "@/lib/account";
import { requireWorkspace } from "@/lib/auth";
import { customerProfiles } from "@/lib/db/customers";
import { studio } from "@/lib/db/studio";
import { workspacePage } from "@/lib/site-metadata";
import Guide from "./guide";
import "./guide.css";

export const metadata = workspacePage("Infinite Creator Guide");

export default async function GuidePage() {
  const { workspace, user } = await requireWorkspace();
  const [brand, profiles] = await Promise.all([
    studio(user.id, workspace.id).profile(),
    workspace.role === "member"
      ? []
      : customerProfiles(user.id, workspace.id).list(),
  ]);
  return (
    <Guide
      key={user.id + workspace.id}
      settings={{
        userId: user.id,
        account: (await currentAccount()).active?.id ?? null,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        canEdit: workspace.role !== "member",
        revision: brand.revision,
        profiles: profiles.map(({ id, name, revision }) => ({
          id,
          name,
          revision,
        })),
        name: user.name || "Creator",
      }}
    />
  );
}
