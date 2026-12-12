import EditPage from "../../editor-page";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <EditPage id={(await params).id} kind="carousel" />;
}
