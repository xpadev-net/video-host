import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { DashboardLayout } from "@/components/Dashboard/DashboardLayout";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_app/dashboard")({
  beforeLoad: async ({ location }) => {
    // The browser auth client uses a same-origin URL when VITE_API_ENDPOINT
    // is empty, which Node's fetch cannot parse during SSR. Session cookies
    // are also unavailable there, so run the guard after hydration.
    if (typeof window === "undefined") return;
    const { data, error } = await authClient.getSession();
    if (error) throw new Error("ログイン状態を確認できませんでした");
    if (!data?.user) {
      throw redirect({
        to: "/login",
        search: { callback: `${location.pathname}${location.searchStr}` },
      });
    }
  },
  component: DashboardRoute,
});

function DashboardRoute() {
  return (
    <DashboardLayout>
      <Outlet />
    </DashboardLayout>
  );
}
