import { createFileRoute } from "@tanstack/react-router";
import { NewSeriesPage } from "./_app.dashboard.series.new";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/series/new",
)({
  head: () => ({ meta: [{ title: "シリーズを作成 | システム管理" }] }),
  component: NewSeriesPage,
});
