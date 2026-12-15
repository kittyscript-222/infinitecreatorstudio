import { track } from "@/lib/trace";
import { requireWorkspace } from "@/lib/auth";
import { scopedDb, redeem } from "@/lib/db/scoped";
import { redirect } from "next/navigation";
import { z } from "zod";
import Shell from "../shell";
import Invite from "./invite";
async function create(_: string, data: FormData) {
  "use server";
  return track("action.team.create", async () => {
    const { workspace, user } = await requireWorkspace();
    const email = z
      .email()
      .max(254)
      .safeParse(String(data.get("email")).trim().toLowerCase());
    if (!email.success || email.data === user.email)
      return "Enter a different valid email.";
    return scopedDb(user.id, workspace.id).invite(email.data);
  });
}
export default async function Team({
  searchParams,
}: {
  searchParams: Promise<{ invalid?: string }>;
}) {
  const { workspace } = await requireWorkspace();
  return (
    <Shell team>
      <div className="eyebrow blue">Workspace · {workspace.role}</div>
      <h1>Team</h1>
      <p>
        {workspace.name} · {workspace.id.slice(0, 6)}
      </p>
      <hr />
      <div className="grid lg:grid-cols-2 gap-5">
        {workspace.role !== "member" && (
          <section className="panel">
            <h2>Invite a member</h2>
            <p>
              Share a single-use code privately. Only the invited email can
              accept it within 24 hours.
            </p>
            <Invite action={create} />
          </section>
        )}
        <section className="panel">
          <h2>Join another workspace</h2>
          <p>
            Enter the code from your workspace owner. For security, you’ll sign
            in again after joining.
          </p>
          {(await searchParams).invalid && (
            <p role="alert">
              Check your code and the email you signed in with. The code may
              have expired.
            </p>
          )}
          <form
            action={async (data) => {
              "use server";
              return track("action.team.join", async () => {
                const { user } = await requireWorkspace();
                const code = String(data.get("code")).trim();
                if (
                  !/^[a-f0-9]{64}$/.test(code) ||
                  !(await redeem(user.id, code))
                )
                  redirect("/team?invalid=1");
                redirect("/login");
              });
            }}
          >
            <label>
              Invitation code
              <input name="code" autoComplete="off" required maxLength={64} />
            </label>
            <button>Join workspace</button>
          </form>
        </section>
      </div>
    </Shell>
  );
}
