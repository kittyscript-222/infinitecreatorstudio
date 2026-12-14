"use server";
import { requireWorkspace } from "@/lib/auth";
import { currentAccount, remember } from "@/lib/account";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export async function selectInstagram(form: FormData) {
  const { workspace, user } = await requireWorkspace();
  const account = String(form.get("account"));
  if (
    workspace.id !== form.get("workspace") ||
    workspace.role === "member" ||
    (account && !(await currentAccount()).options.some((a) => a.id === account))
  )
    redirect("/settings/instagram");
  await remember(user.id, workspace.id, account);
}
export async function selectWorkspace(data: FormData) {
  const { list } = await requireWorkspace();
  const id = String(data.get("id"));
  if (!list.some((w) => w.id === id)) throw Error("No access");
  (await cookies()).set("studio", id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.APP_URL?.startsWith("https"),
  });
  redirect("/overview");
}
