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

const groups = [
  [
    "Home",
    LayoutDashboard,
    [
      ["Overview", "/overview"],
      ["Review queue", "/review"],
    ],
  ],
  [
    "Create",
    SquarePen,
    [
      ["Create my week", "/week"],
      ["Trend Radar", "/trends"],
      ["Idea Bank", "/ideas"],
      ["Reel Studio", "/reels"],
      ["Carousels", "/carousels"],
      ["Image Library", "/library"],
      ["Content library", "/content"],
    ],
  ],
  ["Calendar", CalendarDays, [["Planner", "/planner"]]],
  [
    "Inbox",
    MessageSquare,
    [
      ["Conversations", "/agents"],
      ["Pipeline", "/pipeline"],
    ],
  ],
  [
    "Grow",
    ChartColumn,
    [
      ["Performance", "/performance"],
      ["Audience", "/audience"],
    ],
  ],
  [
    "Business",
    Store,
    [
      ["Offers", "/offers"],
      ["Store", "/store"],
      ["Automations", "/automations"],
    ],
  ],
  [
    "Settings",
    Settings,
    [
      ["Instagram", "/settings/instagram"],
      ["Train your voice", "/onboarding"],
      ["Design system", "/settings/design"],
      ["Team", "/team"],
      ["Plan", "/billing"],
    ],
  ],
] as const;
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
  const tool = {
    workspace: workspace.id,
    account: chosen?.id,
    active,
    ai: configured(),
  };
  const nav = (
    <nav aria-label="Studio navigation">
      {groups.map(([label, Icon, items]) => {
        const links = items.filter(
          ([, url]) =>
            !member ||
            ![
              "/agents",
              "/pipeline",
              "/audience",
              "/automations",
              "/settings/instagram",
              "/store",
            ].includes(url),
        );
        if (!links.length) return null;
        const selected = links.some(
          ([, url]) => url === (team ? "/team" : active),
        );
        if (links.length === 1)
          return (
            <Link
              key={label}
              className={selected ? "current" : ""}
              href={links[0][1]}
            >
              <Icon />
              {label === "Business" ? "Offers" : label}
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
                aria-current={
                  url === (team ? "/team" : active) ? "page" : undefined
                }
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
          <Link className="blue" href="/review">
            Review queue
          </Link>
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
        <Link href="/overview">
          <LayoutDashboard />
          Home
        </Link>
        <Link href="/planner">
          <CalendarDays />
          Calendar
        </Link>
        <StudioTools mode="mobile" {...tool} />
        <Link href={member ? "/review" : "/agents"}>
          <MessageSquare />
          {member ? "Review" : "Inbox"}
        </Link>
        <Link href="/performance">
          <ChartColumn />
          Grow
        </Link>
      </nav>
    </div>
  );
}
