import { createFileRoute } from "@tanstack/react-router";
import { NewVideoPage } from "./_app.dashboard.videos.new";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/videos/new",
)({
  head: () => ({ meta: [{ title: "動画をアップロード | システム管理" }] }),
  component: NewVideoPage,
});
