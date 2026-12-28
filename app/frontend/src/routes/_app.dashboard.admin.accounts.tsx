import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/dashboard/admin/accounts")({
  beforeLoad: () => {
    throw redirect({
      href: "/admin/accounts",
      reloadDocument: true,
      replace: true,
    });
  },
});
