import { createFileRoute } from "@tanstack/react-router";
import { EditSeriesPageContent } from "./_app.dashboard.series.$id.edit";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/series/$id/edit",
)({
  head: () => ({ meta: [{ title: "シリーズを編集 | システム管理" }] }),
  component: ManagedEdit,
});
function ManagedEdit() {
  const { id } = Route.useParams();
  return <EditSeriesPageContent id={id} />;
}
