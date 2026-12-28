import { createFileRoute } from "@tanstack/react-router";
import { VideosPage } from "./_app.dashboard.videos.index";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/videos/",
)({
  head: () => ({ meta: [{ title: "動画管理 | システム管理" }] }),
  component: VideosPage,
});
