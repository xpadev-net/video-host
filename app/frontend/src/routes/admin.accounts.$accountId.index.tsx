import { createFileRoute } from "@tanstack/react-router";
import { AccountDetail } from "@/components/Admin/AccountDetail";

export const Route = createFileRoute("/admin/accounts/$accountId/")({
  head: () => ({ meta: [{ title: "アカウント詳細 | システム管理" }] }),
  component: AccountPage,
});

function AccountPage() {
  const { accountId } = Route.useParams();
  return <AccountDetail key={accountId} accountId={accountId} />;
}
