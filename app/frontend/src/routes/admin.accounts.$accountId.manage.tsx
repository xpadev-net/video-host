import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ManagedAccount } from "@/components/Admin/ManagedAccount";

export const Route = createFileRoute("/admin/accounts/$accountId/manage")({
  validateSearch: (search: Record<string, unknown>): { profile?: string } => ({
    profile: typeof search.profile === "string" ? search.profile : undefined,
  }),
  component: ManagedRoute,
});

function ManagedRoute() {
  const { accountId } = Route.useParams();
  const { profile } = Route.useSearch();
  return (
    <ManagedAccount key={accountId} accountId={accountId} requested={profile}>
      <Outlet />
    </ManagedAccount>
  );
}
