import { createFileRoute } from "@tanstack/react-router";
import { PlaylistsPage } from "./_app.dashboard.playlists.index";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/playlists/",
)({
  head: () => ({ meta: [{ title: "プレイリスト管理 | システム管理" }] }),
  component: PlaylistsPage,
});
