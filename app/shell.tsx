import { Brand } from "./brand";
import {
  LayoutDashboard,
  Radar,
  Lightbulb,
  LayoutGrid,
  Images,
  Clapperboard,
  CalendarDays,
  ChartColumn,
  MessageSquare,
  Users,
  Mail,
  Store,
  Sparkles,
  Zap,
  CreditCard,
  LogOut,
  UserPlus,
  Menu,
  ChevronDown,
} from "lucide-react";
import Link from "next/link";
import { requireWorkspace, signOut } from "@/lib/auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
const sections = [
  ["Research", ["Trend Radar", "Idea Bank"], [Radar, Lightbulb]],
  [
    "Create",
    ["Carousels", "Image Library", "Reel Studio"],
    [LayoutGrid, Images, Clapperboard],
  ],
  ["Publish", ["Planner", "Performance"], [CalendarDays, ChartColumn]],
  [
    "Convert",
    ["AI agents", "Pipeline", "Audience", "Store"],
    [MessageSquare, Users, Mail, Store],
  ],
  [
    "Setup",
    ["Train your voice", "Automations", "Plan"],
    [Sparkles, Zap, CreditCard],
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
}: {
  children: React.ReactNode;
  team?: boolean;
}) {
  const { workspace, user, list } = await requireWorkspace();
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
          <Link href="/overview">Overview</Link>
          <Link href="/team">Team</Link>
          <Logout />
        </details>
        <div className="rail">
          <details className="picker">
            <summary>
              {workspace.name} <ChevronDown size={17} />
            </summary>
            {list.map((w) => (
              <form
                key={w.id}
                action={async (data: FormData) => {
                  "use server";
                  const { list } = await requireWorkspace();
                  const id = String(data.get("id"));
                  if (!list.some((w) => w.id === id)) throw Error("No access");
                  (await cookies()).set("studio", id, {
                    httpOnly: true,
                    sameSite: "lax",
                    secure: process.env.APP_URL?.startsWith("https"),
                  });
                  redirect("/overview");
                }}
              >
                <input type="hidden" name="id" value={w.id} />
                <button type="submit" className="bare">
                  {w.name} · {w.role} · {w.id.slice(0, 6)}
                </button>
              </form>
            ))}
          </details>
          <nav>
            <Link className={team ? "" : "current"} href="/overview">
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
                  const Icon = icons[j];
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
            <p>Invite your team now. Content tools are coming soon.</p>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">{user.email}</span>
              <Logout />
            </div>
          </footer>
        </div>
      </aside>
      <main id="main" className="workspace">
        {children}
      </main>
    </div>
  );
}
