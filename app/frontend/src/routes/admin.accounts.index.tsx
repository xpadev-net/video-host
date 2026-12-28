import { createFileRoute } from "@tanstack/react-router";
import { AccountList } from "@/components/Admin/AccountList";

export const Route = createFileRoute("/admin/accounts/")({
  head: () => ({ meta: [{ title: "アカウント管理 | システム管理" }] }),
  component: AccountList,
});
