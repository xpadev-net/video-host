import { createFileRoute } from "@tanstack/react-router";
import { ProfileManagement } from "@/components/Dashboard/AccountSwitcher";
import { PageHeader } from "@/components/ui/page";

export const Route = createFileRoute("/_app/dashboard/profiles")({
  head: () => ({ meta: [{ title: "プロフィール管理" }] }),
  component: ProfilesPage,
});

export function ProfilesPage() {
  return (
    <>
      <PageHeader title="プロフィール管理" />
      <ProfileManagement />
    </>
  );
}
