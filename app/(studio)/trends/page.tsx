import Collection from "../collection";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  return <Collection kind="trend" from={(await searchParams).from} />;
}
