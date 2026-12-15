import { workspacePage } from "@/lib/site-metadata";
import Collection from "../collection";
export const metadata = workspacePage("Carousel Studio");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ example?: string; hook?: string; from?: string }>;
}) {
  return (
    <Collection
      kind="carousel"
      example={(await searchParams).example}
      hook={(await searchParams).hook}
      from={(await searchParams).from}
    />
  );
}
