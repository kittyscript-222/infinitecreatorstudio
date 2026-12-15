import { workspacePage } from "@/lib/site-metadata";
import { currentAccount } from "@/lib/account";
import { editorial } from "@/lib/db/editorial";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { customerProfiles } from "@/lib/db/customers";
import { fromBrand } from "@/lib/customers";
import Profiles from "./profiles";

export const metadata = workspacePage("Customer Profiles");
export default async function Page() {
  const s = await context();
  const account = (await currentAccount()).active;
  const [list, offers, profile, counts] = await Promise.all([
    customerProfiles(s.userId, s.id).list(true),
    s.offers(),
    s.profile(),
    editorial(s.userId, s.id).byReader(account?.id),
  ]);
  return (
    <Shell active="/customers">
      <Profiles
        key={s.id}
        workspace={s.id}
        initial={fromBrand(profile)}
        manage={s.role !== "member"}
        rows={list.map(({ id, name, answers, revision, archived }) => ({
          id,
          name,
          answers,
          revision,
          archived,
          mix: Object.fromEntries(
            counts
              .filter((item) => item.reader === id)
              .map((item) => [item.goal, item.total]),
          ),
        }))}
        products={offers.map(({ id, name, avatarId }) => ({
          id,
          name,
          avatarId,
        }))}
      />
    </Shell>
  );
}
