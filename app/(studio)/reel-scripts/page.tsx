import { workspacePage } from "@/lib/site-metadata";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { currentAccount } from "@/lib/account";
import { content } from "@/lib/db/content";
import { customerProfiles } from "@/lib/db/customers";
import { choices } from "@/lib/customers";
import { configured } from "@/lib/ai/provider";
import Shelf from "../shelf";

export const metadata = workspacePage("Reel scripts");
export default async function ReelScripts() {
  const s = await context();
  const account = (await currentAccount()).active?.id;
  const db = content(s.userId, s.id);
  const [items, profile, offers, people, balance] = await Promise.all([
    db.list("reel", 50, account),
    s.profile(),
    s.offers(),
    customerProfiles(s.userId, s.id).list(),
    db.balance(),
  ]);
  return (
    <Shell active="/reel-scripts">
      <div className="eyebrow">Create</div>
      <h1>Reel scripts</h1>
      <p>
        Start with an idea, write a timed script and rehearse it with the
        teleprompter.
      </p>
      {items.length > 0 && (
        <a className="blue" href="#recent">
          View saved scripts ↓
        </a>
      )}
      <Shelf
        key={JSON.stringify([s.id, s.userId, account])}
        id={s.id}
        userId={s.userId}
        role={s.role}
        account={account}
        kind="reel"
        items={items}
        customers={choices(people)}
        offers={offers.map(({ name, id, avatarId }) => ({
          name,
          id,
          avatarId,
        }))}
        reader={profile.audienceName || profile.audienceSummary || ""}
        pillars={profile.pillars ?? []}
        balance={balance}
        ai={configured()}
        saved={[]}
        topical={[]}
        history={[]}
        winners={[]}
      />
    </Shell>
  );
}
