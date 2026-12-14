import StudioPicker from "./studio-picker";
import { currentAccount } from "@/lib/account";
import { Brand } from "./brand";
import {
  LayoutDashboard,
  CalendarRange,
  Radar,
  Lightbulb,
  LayoutGrid,
  Images,
  Clapperboard,
  CalendarDays,
  Files,
  ChartColumn,
  MessageSquare,
  Users,
  Mail,
  Store,
  Sparkles,
  Zap,
  CreditCard,
  Palette,
  LogOut,
  UserPlus,
  Menu,
} from "lucide-react";
import Link from "next/link";
import { requireWorkspace, signOut } from "@/lib/auth";

const routes: Record<string, string> = {
  "Create my week": "/week",
  "AI agents": "/agents",
  Pipeline: "/pipeline",
  Audience: "/audience",
  Automations: "/automations",
  Instagram: "/settings/instagram",
  "Content library": "/content",
  Planner: "/planner",
  Performance: "/performance",
  "Trend Radar": "/trends",
  "Idea Bank": "/ideas",
  "Image Library": "/library",
  Carousels: "/carousels",
  "Reel Studio": "/reels",
  Plan: "/billing",
  "Train your voice": "/onboarding",
  "Design system": "/settings/design",
  Offers: "/offers",
  Store: "/store",
};
const sections = [
  [
    "Research",
    ["Create my week", "Trend Radar", "Idea Bank"],
    [CalendarRange, Radar, Lightbulb],
  ],
  [
    "Create",
    ["Carousels", "Image Library", "Reel Studio"],
    [LayoutGrid, Images, Clapperboard],
  ],
  [
    "Publish",
    ["Content library", "Planner", "Performance"],
    [Files, CalendarDays, ChartColumn],
  ],
  [
    "Convert",
    ["AI agents", "Pipeline", "Audience", "Offers", "Store"],
    [MessageSquare, Users, Mail, CreditCard, Store],
  ],
  [
    "Setup",
    ["Instagram", "Train your voice", "Design system", "Automations", "Plan"],
    [Images, Sparkles, Palette, Zap, CreditCard],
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
  const visible = (title: string) =>
    workspace.role !== "member" ||
    ![
      "AI agents",
      "Pipeline",
      "Audience",
      "Automations",
      "Instagram",
      "Store",
    ].includes(title);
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
          <Link href="/overview">Overview</Link>
          {Object.entries(routes)
            .filter(([title]) => visible(title))
            .map(([title, path]) => (
              <Link key={path} href={path}>
                {title}
              </Link>
            ))}
          <Link href="/team">Team</Link>
          <Logout />
        </details>
        <div className="rail">
          <StudioPicker {...picker} />
          <nav>
            <Link
              className={!team && active === "/overview" ? "current" : ""}
              href="/overview"
            >
              <LayoutDashboard />
              Overview
            </Link>
            <Link className={team ? "current" : ""} href="/team">
              <UserPlus />
              Team
            </Link>
            {sections.map(([name, labels, icons], i) => (
              <div key={name}>
                <div className="eyebrow">
                  {i < 4 ? "0" + (i + 1) + " · " : ""}
                  {name}
                </div>
                {labels.map((label, j) => {
                  if (!visible(label)) return null;
                  const Icon = icons[j];
                  if (routes[label])
                    return (
                      <Link
                        key={label}
                        href={routes[label]}
                        className={
                          !team && active === routes[label] ? "current" : ""
                        }
                      >
                        <Icon />
                        {label}
                      </Link>
                    );
                  return (
                    <span aria-disabled="true" title="Coming soon" key={label}>
                      <Icon />
                      {label}
                    </span>
                  );
                })}
              </div>
            ))}
          </nav>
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
        {chosen?.expired && active !== routes.Instagram && (
          <p role="status" className="panel mb-4">
            Studio access to @{chosen.handle} has expired.{" "}
            <Link href={routes.Instagram} className="blue">
              Review Instagram access →
            </Link>
          </p>
        )}
        {children}
      </main>
    </div>
  );
}
