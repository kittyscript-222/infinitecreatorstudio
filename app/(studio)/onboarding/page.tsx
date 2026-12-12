import Shell from "@/app/shell";
import { context } from "@/lib/context";
import Trainer from "./trainer";
export default async function Onboarding() {
  const s = await context();
  return (
    <Shell active="/onboarding">
      <Trainer key={s.id} profile={await s.profile()} />
    </Shell>
  );
}
