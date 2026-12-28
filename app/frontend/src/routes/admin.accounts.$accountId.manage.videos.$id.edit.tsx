import { createFileRoute } from "@tanstack/react-router";
import { EditVideoPageContent } from "./_app.dashboard.videos.$id.edit";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/videos/$id/edit",
)({
  head: () => ({ meta: [{ title: "動画を編集 | システム管理" }] }),
  component: ManagedEdit,
});
function ManagedEdit() {
  const { id } = Route.useParams();
  return <EditVideoPageContent id={id} />;
}
