import { workspacePage } from "@/lib/site-metadata";
import Collection from "../collection";
export const metadata = workspacePage("Reel Studio");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; hook?: string }>;
}) {
  return (
    <Collection
      kind="reel"
      from={(await searchParams).from}
      hook={(await searchParams).hook}
    />
  );
}
