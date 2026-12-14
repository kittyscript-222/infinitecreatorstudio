import { currentAccount, remember } from "@/lib/account";
import { Brand } from "./brand";
import {
  LayoutDashboard,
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
  ChevronDown,
} from "lucide-react";
import Link from "next/link";
import { requireWorkspace, signOut } from "@/lib/auth";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
const routes: Record<string, string> = {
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
  ["Research", ["Trend Radar", "Idea Bank"], [Radar, Lightbulb]],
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
  const workspaceId = workspace.id;
  async function choose(form: FormData) {
    "use server";
    const { workspace: w, user } = await requireWorkspace();
    const id = String(form.get("account"));
    if (
      w.id !== workspaceId ||
      w.role === "member" ||
      (id && !(await currentAccount()).options.some((a) => a.id === id))
    )
      redirect("/settings/instagram");
    await remember(user.id, w.id, id);
  }
  const useNavigation = [
    "/agents",
    "/pipeline",
    "/performance",
    "/settings/instagram",
  ].includes(active);
  const picker = () => (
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
                : { action: choose.bind(null) })}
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
  );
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
          {picker()}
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
          {picker()}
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
        {children}
      </main>
    </div>
  );
}
