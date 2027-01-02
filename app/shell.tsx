import { track } from "@/lib/trace";
import { CreateButton, Launch } from "./launch";
import { content } from "@/lib/db/content";
import StudioHelp from "./studio-help";
import StudioPicker from "./studio-picker";
import { currentAccount } from "@/lib/account";
import { Brand } from "./brand";
import {
  LayoutDashboard,
  CalendarDays,
  ChartColumn,
  MessageSquare,
  Compass,
  FolderOpen,
  LogOut,
  Menu,
  Settings,
  Coins,
} from "lucide-react";
import Link from "next/link";
import { requireWorkspace, signOut } from "@/lib/auth";
import { configured } from "@/lib/ai/provider";
import StudioTools from "./studio-tools";

import { studioMap } from "./studio-map";
import ToolFinder from "./tool-finder";
const primary = [
  ["Today", "/overview", LayoutDashboard, ["/director"]],
  ["Discover", "/trends", Compass, ["/ideas"]],
  [
    "Create",
    "/content",
    FolderOpen,
    ["/carousels", "/reel-scripts", "/reels", "/week", "/library"],
  ],
  ["Publish", "/planner", CalendarDays, ["/review"]],
  [
    "Grow",
    "/agents",
    MessageSquare,
    [
      "/pipeline",
      "/audience/campaigns",
      "/audience",
      "/automations",
      "/offers",
      "/store",
    ],
  ],
  ["Analytics", "/performance", ChartColumn, []],
] as const;
const auxiliary = [
  "/agency",
  "/settings/instagram",
  "/settings/posting-goals",
  "/team",
  "/billing",
  "/settings/design",
  "/onboarding",
  "/customers",
];
export function Logout() {
  return (
    <form
      action={async () => {
        "use server";
        return track("action.shell.signOut", async () => {
          await signOut({ redirectTo: "/login" });
        });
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
  const balance = await content(user.id, workspace.id).balance();
  const extra = auxiliary.flatMap((href) =>
    directory.filter((t) => t.href === href),
  );
  const nav = (
    <nav aria-label="Studio navigation">
      {primary.map(([label, root, Icon, sub]) => {
        const url = member && root === "/agents" ? "/offers" : root;
        if (!directory.some((t) => t.href === url)) return null;
        const selected = route === url || sub.some((p) => p === route);
        return (
          <div key={url}>
            <Link
              href={url}
              aria-current={route === url ? "page" : undefined}
              className={selected && route === url ? "current" : ""}
            >
              <Icon />
              {label}
            </Link>
            {selected && sub.some((href) => href !== url) && (
              <div className="nav-group">
                {sub
                  .filter(
                    (href) =>
                      href !== url && directory.some((t) => t.href === href),
                  )
                  .map((href) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={route === href ? "page" : undefined}
                    >
                      {directory.find((t) => t.href === href)?.name}
                    </Link>
                  ))}
              </div>
            )}
          </div>
        );
      })}
      <details className="nav-group" open={auxiliary.includes(route)}>
        <summary>
          <Settings />
          Settings
        </summary>
        <Link href="/login?request=1">Set or reset password</Link>
        {extra.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={route === t.href ? "page" : undefined}
          >
            {t.name}
          </Link>
        ))}
      </details>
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
          <CreateButton className="studio-new" />
          {nav}
          <footer>
            <Link href="/billing" className="credit-balance">
              <Coins size={16} />
              {balance} credits
            </Link>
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
          <ToolFinder
            key={[workspace.id, user.id, chosen?.id].join(":")}
            user={user.id}
            workspace={workspace.id}
            account={chosen?.id ?? ""}
            handle={chosen?.handle}
            member={member}
            active={route}
          />
          <StudioTools
            userId={user.id}
            key={JSON.stringify([user.id, workspace.id, chosen?.id, route])}
            {...tool}
            member={member}
          />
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
      <Launch
        key={[workspace.id, user.id, chosen?.id].join(":")}
        workspace={workspace.id}
        user={user.id}
        account={chosen?.id}
        handle={chosen?.handle}
        ai={tool.ai}
        member={member}
        balance={balance}
      />
      <StudioHelp
        key={workspace.id + user.id}
        workspace={workspace.id}
        userId={user.id}
        member={member}
      />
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
          Calendar
        </Link>
        <CreateButton className="secondary small" />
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
          Analytics
        </Link>
      </nav>
    </div>
  );
}
