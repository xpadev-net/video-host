import { createFileRoute } from "@tanstack/react-router";
import { ProfilesPage } from "./_app.dashboard.profiles";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/profiles",
)({
  head: () => ({ meta: [{ title: "プロフィール管理 | システム管理" }] }),
  component: ProfilesPage,
});
