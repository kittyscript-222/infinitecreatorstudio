import { workspacePage } from "@/lib/site-metadata";
import Link from "next/link";
import Shell from "@/app/shell";
import { context } from "@/lib/context";
import Trainer from "./trainer";
export const metadata = workspacePage("Brand Voice");
export default async function Onboarding() {
  const s = await context();
  return (
    <Shell active="/onboarding">
      <Link className="blue mr-6" href="/guide">
        Infinite Creator Guide →
      </Link>
      <Link className="blue mr-6" href="/customers">
        Customer profiles →
      </Link>
      <Link className="blue" href="/week#start">
        Quick start · Plan a week with three questions →
      </Link>
      <Trainer key={s.id} profile={await s.profile()} />
    </Shell>
  );
}
