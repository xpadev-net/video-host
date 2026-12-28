import { createFileRoute } from "@tanstack/react-router";
import { NewPlaylistPage } from "./_app.dashboard.playlists.new";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/playlists/new",
)({
  head: () => ({ meta: [{ title: "プレイリストを作成 | システム管理" }] }),
  component: NewPlaylistPage,
});
