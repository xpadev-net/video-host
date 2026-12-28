import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { ArrowLeft, Bot, ShieldCheck, Users } from "lucide-react";
import { useLayoutEffect } from "react";
import { SWRConfig } from "swr";
import {
  adminModeAtom,
  restoreLoginAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { Button } from "@/components/ui/button";
import { PageState } from "@/components/ui/page";
import { SiteName } from "@/contexts/env";
import { useAccount } from "@/hooks/useAccount";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/admin")({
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
        search: { callback: location.pathname + location.searchStr },
      });
    }
  },
  component: AdminRoute,
});

function AdminRoute() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return <DashboardLoading />;
  if (!data) {
    return (
      <PageState
        standalone
        title="ログインが必要です"
        action={
          <Button asChild>
            <a href="/login?callback=/admin">ログイン</a>
          </Button>
        }
      />
    );
  }
  // Never reuse the previous session's role, directory or delegated data.
  return (
    <SWRConfig key={data.session.id} value={{ provider: () => new Map() }}>
      <AdminGuard login={data.session.id} />
    </SWRConfig>
  );
}

function AdminGuard({ login }: { login: string }) {
  // useAccount always reads the real server role without delegated headers.
  const { data: account, isLoading, error, mutate } = useAccount();
  const restore = useSetAtom(restoreLoginAtom);
  const [active, setActive] = useAtom(adminModeAtom);
  const allowed = account?.role === "ADMIN";
  useLayoutEffect(() => {
    restore(login);
    if (!allowed) return;
    setActive(true);
    return () => setActive(false);
  }, [allowed, login, restore, setActive]);

  if (isLoading || (allowed && !active)) return <DashboardLoading />;
  if (!allowed) {
    return (
      <PageState
        standalone
        alert
        title={
          error ? "管理者権限を確認できませんでした" : "管理者権限が必要です"
        }
        action={
          <>
            {error && <Button onClick={() => void mutate()}>再試行</Button>}
            <Button asChild variant="outline">
              <a href="/">サイトに戻る</a>
            </Button>
          </>
        }
      />
    );
  }

  return <AdminLayout />;
}

const navigation = [
  { to: "/admin/accounts", label: "アカウント", icon: Users },
  { to: "/admin/bots", label: "Bot管理", icon: Bot },
] as const;

function AdminLayout() {
  const locked = useAtomValue(uploadSelectionLockedAtom);
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 font-semibold">
            <ShieldCheck className="size-5" aria-hidden="true" />
            システム管理
          </div>
          <nav
            aria-label="システム管理"
            className="order-last flex w-full gap-1 text-sm sm:order-none sm:w-auto"
          >
            {navigation.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className="flex min-h-10 items-center gap-2 rounded-md px-3 text-muted-foreground hover:bg-accent aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden max-w-48 truncate text-sm text-muted-foreground lg:block">
              {SiteName}
            </span>
            {locked ? (
              <span role="status" className="text-sm text-muted-foreground">
                アップロード中
              </span>
            ) : (
              <Button asChild variant="outline" size="sm">
                <a href="/dashboard">
                  <ArrowLeft aria-hidden="true" />
                  管理を終了
                </a>
              </Button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1200px] p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  );
}
