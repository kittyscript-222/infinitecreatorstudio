"use client";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { selectInstagram, selectWorkspace } from "./select-studio";
type Workspace = { name: string; id: string; role: string };
type Account = {
  id: string;
  handle: string;
  manual: boolean;
  expired: boolean;
};
export default function StudioPicker({
  workspace,
  list,
  options,
  selected,
  active,
}: {
  workspace: Workspace;
  list: Workspace[];
  options: Account[];
  selected?: string;
  active: string;
}) {
  const workspaceId = workspace.id,
    chosen = options.find((a) => a.id === selected);
  const useNavigation = [
    "/agents",
    "/pipeline",
    "/director",
    "/performance",
    "/week",
    "/settings/instagram",
  ].includes(active);
  return (
    <details className="picker">
      <summary>
        <span>
          {workspace.name}
          {chosen && (
            <small>
              @{chosen.handle}
              {chosen.manual ? " · Manual" : chosen.expired ? " · Expired" : ""}
            </small>
          )}
        </span>{" "}
        <ChevronDown size={17} />
      </summary>
      {workspace.role !== "member" && (
        <>
          <div className="eyebrow">Instagram</div>
          {[
            { id: "", handle: "All accounts", manual: false, expired: false },
            ...options,
          ].map((a) => (
            <form
              key={a.id}
              {...(useNavigation
                ? { method: "post", action: "/api/instagram/selection" }
                : { action: selectInstagram })}
            >
              <input type="hidden" name="workspace" value={workspaceId} />
              <input type="hidden" name="page" value={active} />
              <button
                className="bare"
                name="account"
                value={a.id}
                aria-pressed={(chosen?.id ?? "") === a.id}
              >
                {a.id ? "@" : ""}
                {a.handle}
                {a.manual ? " · Manual" : a.expired ? " · Expired" : ""}
              </button>
            </form>
          ))}
          <Link href="/settings/instagram#add-account">+ Add account</Link>
        </>
      )}
      <div className="eyebrow">Workspaces</div>
      {list.map((w) => (
        <form key={w.id} action={selectWorkspace}>
          <input type="hidden" name="id" value={w.id} />
          <button type="submit" className="bare">
            {w.name} · {w.role} · {w.id.slice(0, 6)}
          </button>
        </form>
      ))}
    </details>
  );
}
