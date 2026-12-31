import { accountKits } from "@/lib/db/kits";
import { readGuideBrain } from "@/lib/db/guide-profile";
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
  const { active } = await currentAccount();
  const [brand, profiles, brain, kit] = await Promise.all([
    studio(user.id, workspace.id).profile(),
    workspace.role === "member"
      ? []
      : customerProfiles(user.id, workspace.id).list(),
    readGuideBrain(user.id, workspace.id, active?.id),
    accountKits(user.id, workspace.id, active?.id).read(),
  ]);
  function pick(source: object | null, names: string[]) {
    return Object.fromEntries(
      Object.entries(source ?? {}).filter(([k, v]) => names.includes(k) && !!v),
    );
  }
  return (
    <Guide
      key={user.id + workspace.id + (active?.id ?? "")}
      settings={{
        userId: user.id,
        account: active?.id ?? null,
        accountLabel: active ? "@" + active.handle : "Unassigned drafts",
        brainRevision: brain.revision,
        guide: brain.guide,
        existing: pick(brain.value, [
          "audience",
          "language",
          "stories",
          "beliefs",
          "avoid",
          "objections",
          "styleNotes",
          "research",
          "researchLinks",
          "guideDesign",
        ]),
        voice:
          workspace.role === "member"
            ? {}
            : pick(brand, [
                "niche",
                "offerSummary",
                "pillars",
                "audienceSummary",
                "audienceName",
                "audienceSituation",
                "audiencePain",
                "audienceTried",
                "audienceDesire",
                "audienceWords",
                "audienceObjections",
                "audienceStage",
                "storyOrigin",
                "storyMoments",
                "storyDetails",
                "voiceSamples",
                "voiceSummary",
              ]),
        kitRevision: kit.revision,
        brainSharing: !!brain.value?.useAI,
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
