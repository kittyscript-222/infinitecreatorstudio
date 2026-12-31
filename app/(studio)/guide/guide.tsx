"use client";
import { useRef, useEffect } from "react";
import { mountGuide } from "./builder";
import { stageGuide } from "@/lib/guide-transfer";
import { sendBrand, researchCreators } from "./save";

type Settings = {
  guide: import("@/lib/guide-profile").GuideProfile | null;
  existing: Record<string, unknown>;
  voice: Record<string, unknown>;
  account: string | null;
  accountLabel: string;
  brainRevision: number;
  kitRevision: number;
  brainSharing: boolean;
  userId: string;
  workspaceId: string;
  workspaceName: string;
  name: string;
  canEdit: boolean;
  profiles: { id: string; name: string; revision: number }[];
  revision: number;
};

export default function Guide({ settings }: { settings: Settings }) {
  const container = useRef<HTMLDivElement>(null);
  const initial = useRef(settings);
  useEffect(() => {
    const host = container.current!;
    const root = document.createElement("div");
    root.id = "icg-studio";
    root.setAttribute("aria-label", "Infinite Creator Guide");
    root.innerHTML =
      '<div class="by-shell"><div class="save-note" role="status" hidden></div><div id="icg-page"></div><div class="by-live" role="status" aria-live="polite" aria-atomic="true"></div></div>';
    host.replaceChildren(root);
    const dispose = mountGuide(root, {
      ...initial.current,
      save: sendBrand,
      discover: researchCreators,
      launch(
        kind: "reel" | "carousel",
        topic: string,
        intent: "Brand" | "Grow",
        avatarId?: string,
      ) {
        stageGuide(
          sessionStorage,
          initial.current,
          kind,
          topic,
          intent,
          avatarId,
        );
        window.location.assign(
          kind === "reel" ? "/reels#guide" : "/carousels#guide",
        );
      },
    });
    return () => {
      dispose();
      root.remove();
    };
  }, []);
  return <div ref={container}>Opening Infinite Creator Guide…</div>;
}
