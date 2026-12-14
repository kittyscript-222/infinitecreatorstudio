import StudioHelp from "./studio-help";
import StudioPicker from "./studio-picker";
import { currentAccount } from "@/lib/account";
import { Brand } from "./brand";
import {
  LayoutDashboard,
  CalendarDays,
  ChartColumn,
  MessageSquare,
  Store,
  LogOut,
  Menu,
  Settings,
  SquarePen,
} from "lucide-react";
import Link from "next/link";
import { requireWorkspace, signOut } from "@/lib/auth";
import { configured } from "@/lib/ai/provider";
import StudioTools from "./studio-tools";

import { studioGroups, studioMap } from "./studio-map";
import ToolFinder from "./tool-finder";
const icons = {
  Home: LayoutDashboard,
  Create: SquarePen,
  Calendar: CalendarDays,
  Inbox: MessageSquare,
  Grow: ChartColumn,
  Business: Store,
  Settings,
};
export function Logout() {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/login" });
      }}
    >
      <button aria-label="Sign out" title="Sign out" className="bare">
        <LogOut size={18} />
      </button>
    </form>
  );
}
export default async function Shell({
  children,
  team = false,
  active = "/overview",
}: {
  children: React.ReactNode;
  team?: boolean;
  active?: string;
}) {
  const { workspace, user, list } = await requireWorkspace();
  const { active: chosen, options } = await currentAccount();
  const picker = { workspace, list, options, selected: chosen?.id, active };
  const member = workspace.role === "member";
  const directory = studioMap(member);
  const route = team ? "/team" : active;
  const tool = {
    workspace: workspace.id,
    account: chosen?.id,
    active: route,
    advice: directory.find((t) => t.href === route)?.description,
    ai: configured(),
  };
  const nav = (
    <nav aria-label="Studio navigation">
      {studioGroups.map(([label]) => {
        const Icon = icons[label];
        const links = directory
          .filter((t) => t.group === label)
          .map((t) => [t.name, t.href]);
        if (!links.length) return null;
        const selected = links.some(([, url]) => url === route);
        if (links.length === 1)
          return (
            <Link
              key={label}
              className={selected ? "current" : ""}
              aria-current={selected ? "page" : undefined}
              href={links[0][1]}
            >
              <Icon />
              {links[0][0]}
            </Link>
          );
        return (
          <details key={label} open={selected} className="nav-group">
            <summary className={selected ? "current" : ""}>
              <Icon />
              {label}
            </summary>
            {links.map(([name, url]) => (
              <Link
                href={url}
                key={url}
                aria-current={url === route ? "page" : undefined}
              >
                {name}
              </Link>
            ))}
          </details>
        );
      })}
    </nav>
  );
  return (
    <div className="shell">
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip navigation
      </a>
      <aside className="dark">
        <Brand />
        <details className="mobile">
          <summary>
            <Menu /> Menu
          </summary>
          <StudioPicker {...picker} />
          {nav}
          <Logout />
        </details>
        <div className="rail">
          <StudioPicker {...picker} />
          <StudioTools mode="create" {...tool} />
          {nav}
          <footer>
            <div className="eyebrow">Early access</div>
            <p>Drafts stay inside your workspace.</p>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{user.email}</span>
              <Logout />
            </div>
          </footer>
        </div>
      </aside>
      <main
        id="main"
        className={active !== "/overview" ? "workspace wide" : "workspace"}
      >
        <div className="row studio-tools">
          <ToolFinder member={member} active={route} />
          <StudioTools mode="assist" {...tool} />
        </div>
        {chosen?.expired && active !== "/settings/instagram" && (
          <p role="status" className="panel mb-4">
            Studio access to @{chosen.handle} has expired.{" "}
            <Link href="/settings/instagram" className="blue">
              Review Instagram access →
            </Link>
          </p>
        )}
        {children}
      </main>
      <StudioHelp userId={user.id} member={member} />
      <nav className="studio-dock" aria-label="Quick navigation">
        <Link
          aria-current={route === "/overview" ? "page" : undefined}
          href="/overview"
        >
          <LayoutDashboard />
          Home
        </Link>
        <Link
          aria-current={route === "/planner" ? "page" : undefined}
          href="/planner"
        >
          <CalendarDays />
          Planner
        </Link>
        <StudioTools mode="mobile" {...tool} />
        <Link
          aria-current={
            route === (member ? "/review" : "/agents") ? "page" : undefined
          }
          href={member ? "/review" : "/agents"}
        >
          <MessageSquare />
          {member ? "Review" : "Inbox"}
        </Link>
        <Link
          aria-current={route === "/performance" ? "page" : undefined}
          href="/performance"
        >
          <ChartColumn />
          Results
        </Link>
      </nav>
    </div>
  );
}
