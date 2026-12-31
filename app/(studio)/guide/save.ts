"use server";

import { currentAccount } from "@/lib/account";
import { requireWorkspace } from "@/lib/auth";
import { integrateGuide } from "@/lib/db/guide";
import { revalidatePath } from "next/cache";

import { social } from "@/lib/db/social";
import { config, openToken } from "@/lib/instagram";
import { discoverCreators, handles } from "@/lib/guide-discovery";

export async function sendBrand(value: unknown) {
  const { workspace, user } = await requireWorkspace();
  const result = await integrateGuide(
    user.id,
    workspace.id,
    value,
    (await currentAccount()).active?.id ?? null,
  );
  if (!("error" in result)) {
    revalidatePath("/guide");
    revalidatePath("/onboarding");
    if (result.kitRevision) revalidatePath("/settings/design");
    if (result.brainRevision) revalidatePath("/director");
    if (result.customer) revalidatePath("/customers");
  }
  return result;
}

export async function researchCreators(raw: unknown, scope: unknown) {
  const { workspace, user } = await requireWorkspace();
  const { active, rows } = await currentAccount();
  const names = handles.safeParse(raw);
  const row = rows.find((r) => r.id === active?.id);
  const settings = config();
  if (
    workspace.role === "member" ||
    !active ||
    active.id !== scope ||
    !row ||
    active.expired ||
    !settings ||
    !names.success
  )
    return {
      error:
        "Check your active Instagram connection and up to 10 handles, or import post data.",
    };
  try {
    const sealed = await social(user.id, workspace.id).token(
      row.account,
      row.id,
    );
    if (!sealed) throw Error();
    return await discoverCreators(
      names.data,
      openToken(sealed, settings.key, workspace.id + ":" + row.account),
      settings.version,
      row.account,
    );
  } catch {
    return {
      error:
        "Unable to read this connection. Reconnect Instagram or import post data.",
    };
  }
}
