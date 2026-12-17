import { workspacePage } from "@/lib/site-metadata";
import Collection from "../collection";
export const metadata = workspacePage("Reel Studio");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    expand?: string;
    opening?: string;
    from?: string;
    hook?: string;
  }>;
}) {
  return (
    <Collection
      kind="reel"
      opening={(await searchParams).opening}
      expand={(await searchParams).expand}
      from={(await searchParams).from}
      hook={(await searchParams).hook}
    />
  );
}
