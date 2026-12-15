import { track } from "@/lib/trace";
import { workspacePage } from "@/lib/site-metadata";
import { currentAccount } from "@/lib/account";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { planning } from "@/lib/db/planning";
import { instant } from "@/lib/calendar";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import Calendar from "./calendar";
export const metadata = workspacePage("Content Calendar");
export default async function Planner({
  searchParams,
}: {
  searchParams: Promise<{ piece?: string; date?: string }>;
}) {
  const { piece, date } = await searchParams;
  const chosen =
    date && z.iso.date().safeParse(date).success ? date : undefined;
  const s = await context(),
    id = s.id,
    account = (await currentAccount()).active?.id,
    db = planning(s.userId, id);
  const [items, rows] = await Promise.all([
    db.backlog(account, z.uuid().safeParse(piece).data),
    db.stats(account),
  ]);
  async function loadMonth(month: string, after?: string) {
    "use server";
    return track("action.planner.loadMonth", async () => {
      const c = await context(id);
      if ((await currentAccount()).active?.id !== account)
        throw Error("Account changed");
      const key = z
        .string()
        .regex(/^[1-9]\d{3}-(0[1-9]|1[012])$/)
        .parse(month);
      return planning(c.userId, id).monthPage(
        key,
        account,
        z.uuid().optional().parse(after),
      );
    });
  }
  async function move(
    key: string,
    version: number,
    prior: Date | null,
    slot: string,
    zone: string,
    acknowledged: string[],
  ) {
    "use server";
    return track("action.planner.move", async () => {
      const c = await context(id);
      if ((await currentAccount()).active?.id !== account)
        return "Account changed. Reload the planner.";
      let next;
      try {
        next = slot ? instant(slot, zone) : null;
      } catch {
        return "Choose a valid zone and an unambiguous hour.";
      }
      if (next && next <= new Date()) return "Choose a time in the future.";
      const moved = await planning(c.userId, id).move(
        z.uuid().parse(key),
        version,
        prior,
        next,
        zone,
        account,
        z.array(z.uuid()).max(5000).parse(acknowledged),
      );
      if (moved !== true) {
        revalidatePath("/planner");
        return moved === "overlap"
          ? "Another post now overlaps that time. Check the updated calendar before confirming."
          : "This draft changed. Reload the planner.";
      }
      revalidatePath("/planner");
      revalidatePath("/content");
      revalidatePath("/overview");
      return "";
    });
  }
  return (
    <Shell active="/planner">
      <div className="eyebrow">03 · Publish</div>
      <h1>Your month, blocked out</h1>
      <p>
        Drag a draft to a day or select a title and date. Review the saved
        version in Content library to queue approved Instagram carousels when
        publishing is enabled. Other posts require manual publishing.
      </p>
      <Calendar
        initial={piece}
        chosen={chosen}
        key={id + (account ?? "all") + (piece ?? "") + (chosen ?? "")}
        items={items}
        rows={rows}
        loadMonth={loadMonth}
        move={move}
        today={new Date()}
      />
    </Shell>
  );
}
