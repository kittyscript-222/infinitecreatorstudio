import Collection from "../collection";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  return <Collection kind="carousel" from={(await searchParams).from} />;
}
