import { createFileRoute } from "@tanstack/react-router";
import { InvitationsPage } from "./_app.dashboard.invitations";

export const Route = createFileRoute(
  "/admin/accounts/$accountId/manage/invitations",
)({
  head: () => ({ meta: [{ title: "招待 | システム管理" }] }),
  component: InvitationsPage,
});
