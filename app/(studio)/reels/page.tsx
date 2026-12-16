import { workspacePage } from "@/lib/site-metadata";
import Collection from "../collection";
export const metadata = workspacePage("Reel Studio");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    expand?: string;
    video?: string;
    from?: string;
    hook?: string;
  }>;
}) {
  return (
    <Collection
      kind="reel"
      expand={(await searchParams).expand}
      video={(await searchParams).video}
      from={(await searchParams).from}
      hook={(await searchParams).hook}
    />
  );
}
