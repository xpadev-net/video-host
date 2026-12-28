import { createFileRoute } from "@tanstack/react-router";
import { EditPlaylistPageContent } from "./_app.dashboard.playlists.$id.edit";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/playlists/$id/edit",
)({
  head: () => ({ meta: [{ title: "プレイリストを編集 | システム管理" }] }),
  component: ManagedEdit,
});
function ManagedEdit() {
  const { id } = Route.useParams();
  return <EditPlaylistPageContent id={id} />;
}
