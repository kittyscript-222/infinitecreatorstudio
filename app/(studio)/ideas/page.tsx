import Collection from "../collection";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    example?: string;
    hook?: string;
    from?: string;
    expand?: string;
  }>;
}) {
  return (
    <Collection
      kind="idea"
      example={(await searchParams).example}
      hook={(await searchParams).hook}
      expand={(await searchParams).expand}
      from={(await searchParams).from}
    />
  );
}
