import { workspacePage } from "@/lib/site-metadata";
import Collection from "../collection";
export const metadata = workspacePage("Trend Radar");
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  return <Collection kind="trend" from={(await searchParams).from} />;
}
