import Shell from "@/app/shell";
import { context } from "@/lib/context";
import { customerProfiles } from "@/lib/db/customers";
import { fromBrand } from "@/lib/customers";
import Profiles from "./profiles";

export default async function Page() {
  const s = await context();
  const [list, offers, profile] = await Promise.all([
    customerProfiles(s.userId, s.id).list(true),
    s.offers(),
    s.profile(),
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
        }))}
        products={offers.map(({ name, avatarId }) => ({ name, avatarId }))}
      />
    </Shell>
  );
}
