import Collection from "../collection";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; expand?: string }>;
}) {
  return (
    <Collection
      kind="idea"
      expand={(await searchParams).expand}
      from={(await searchParams).from}
    />
  );
}
