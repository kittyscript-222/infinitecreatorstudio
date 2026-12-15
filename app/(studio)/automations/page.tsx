import { workerStatus, jobs } from "@/lib/db/worker";
import { enabled } from "@/lib/publication";
import { deliveryReady } from "@/lib/commerce/mail";
import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { inbox, live } from "@/lib/db/inbox";
import { policy, type defaults } from "@/lib/reply-rules";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Link from "next/link";
import Rules from "./rules";
export const metadata = workspacePage("Automations");

function capabilities() {
  const delivery = live();
  const auto = delivery && process.env.INSTAGRAM_AUTOMATIC === "true";
  return {
    delivery,
    auto,
    publicReply: auto && process.env.INSTAGRAM_PUBLIC_REPLIES === "true",
  };
}
export default async function Page() {
  const s = await context(),
    id = s.id;
  if (s.role === "member") redirect("/overview");
  const [r, products, { rows }] = await Promise.all([
    inbox(s.userId, id).policy(),
    s.offers(),
    currentAccount(),
  ]);
  const available = capabilities();
  const runs = await workerStatus();
  const channels = [
    {
      key: "publish",
      name: "Approved Instagram posts",
      ready: enabled() && rows.some((r) => r.expires > new Date()),
      href: "/planner",
      action: "Open calendar",
    },
    {
      key: "agents",
      name: "Automatic replies",
      ready:
        available.auto &&
        r.enabled &&
        r.automatic &&
        rows.some((r) => r.expires > new Date()),
      href: "/agents",
      action: "Review inbox",
    },
    {
      key: "mail",
      name: "Receipts and subscriber email",
      ready: deliveryReady(),
      href: "/audience",
      action: "View audience",
    },
  ];
  const count = rows.filter((a) => a.expires.getTime() > Date.now()).length;
  async function save(input: typeof defaults, revision: number) {
    "use server";
    return track("action.automations.save", async () => {
      const c = await context(id);
      const data = policy.safeParse(input),
        flags = capabilities();
      if (
        !Number.isSafeInteger(revision) ||
        revision < 0 ||
        revision >= 2147483647 ||
        !data.success ||
        c.role === "member"
      )
        return "Check your permissions and reply settings.";
      const v = data.data;
      if (
        (v.automatic && (!flags.auto || !v.enabled)) ||
        (v.acknowledge && (!flags.publicReply || !v.automatic))
      )
        return "Automatic delivery settings changed. Reload to review the available modes.";
      if (!(await inbox(c.userId, id).configure(v, revision)))
        return "Another person saved changes. Reload to review the latest rules.";
      revalidatePath("/agents");
      revalidatePath("/automations");
      return "";
    });
  }
  return (
    <Shell active="/automations">
      <div className="eyebrow">Setup</div>
      <h1>Automations</h1>
      <p>
        Set reply rules for every Instagram account in this workspace.
        Publishing is managed separately.
      </p>
      <section className="panel fields">
        <h2>Delivery status</h2>
        <p className="hint">
          A successful check means the scheduler ran. Check each item for its
          delivery result.
        </p>
        {channels.map((c) => {
          const run = runs.find((j) => j.task === c.key);
          const healthy =
            run?.completed &&
            !run.failures &&
            ["Running", "Last run succeeded"].includes(run.status) &&
            Date.now() - +run.completed <=
              (jobs.find((j) => j.name === c.key)!.seconds + 120) * 1000;
          return (
            <div className="row" key={c.key}>
              <div>
                <strong>{c.name}</strong>
                <p className="hint">
                  {!c.ready
                    ? "Off"
                    : !run
                      ? "Waiting for first check"
                      : healthy
                        ? "Running · last check " +
                          run.completed
                            ?.toISOString()
                            .slice(0, 16)
                            .replace("T", " ") +
                          " UTC"
                        : "Check delayed or retrying"}
                </p>
              </div>
              <Link className="blue" href={c.href}>
                {c.action} →
              </Link>
            </div>
          );
        })}
      </section>
      <div className="actions-inline">
        <span className="chip">
          {available.delivery
            ? "Live delivery configured"
            : "Live delivery off"}
        </span>
        <Link className="blue" href="/settings/instagram">
          {count
            ? count +
              " unexpired " +
              (count === 1 ? "connection" : "connections") +
              " · Check inbox access"
            : rows.length
              ? "Reconnect Instagram"
              : "Connect Instagram"}{" "}
          →
        </Link>
      </div>
      <Rules
        key={id}
        initial={policy.parse(r)}
        revision={r.revision}
        {...available}
        save={save}
        products={products.map(
          ({
            id,
            name,
            details,
            price,
            currency,
            keyword,
            archived,
            goal,
          }) => ({
            id,
            name,
            details: details.slice(0, 400),
            price,
            currency,
            keyword,
            archived,
            goal,
          }),
        )}
      />
    </Shell>
  );
}
