import { createFileRoute } from "@tanstack/react-router";
import { SeriesPage } from "./_app.dashboard.series.index";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/series/",
)({
  head: () => ({ meta: [{ title: "シリーズ管理 | システム管理" }] }),
  component: SeriesPage,
});
