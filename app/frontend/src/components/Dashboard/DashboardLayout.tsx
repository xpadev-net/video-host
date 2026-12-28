import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bot,
  ChevronDown,
  Film,
  House,
  Inbox,
  Library,
  ListVideo,
  UserRound,
} from "lucide-react";
import { type FC, type ReactNode, useState } from "react";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { Button } from "@/components/ui/button";
import { PageState } from "@/components/ui/page";
import { useAccount } from "@/hooks/useAccount";

interface DashboardLayoutProps {
  children: ReactNode;
}

const navItems = [
  { href: "/dashboard", label: "ダッシュボード", icon: House },
  { href: "/dashboard/videos", label: "動画", icon: Film },
  { href: "/dashboard/series", label: "シリーズ", icon: Library },
  { href: "/dashboard/playlists", label: "プレイリスト", icon: ListVideo },
  { href: "/dashboard/invitations", label: "招待", icon: Inbox },
  { href: "/dashboard/profiles", label: "プロフィール管理", icon: UserRound },
  { href: "/dashboard/bots", label: "Bot管理", icon: Bot },
] as const;

export const DashboardLayout: FC<DashboardLayoutProps> = ({ children }) => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const { data: user, isLoading } = useAccount();
  const [expanded, setExpanded] = useState(false);

  if (isLoading) return <DashboardLoading />;
  if (!user) {
    return (
      <PageState
        title="ログインが必要です"
        description="ダッシュボードにアクセスするにはログインしてください。"
        action={
          <Button asChild>
            <Link to="/login" search={{ callback: pathname }}>
              ログイン
            </Link>
          </Button>
        }
      />
    );
  }

  const current = navItems.find(
    ({ href }) =>
      pathname === href ||
      pathname === `${href}/` ||
      (href !== "/dashboard" && pathname.startsWith(`${href}/`)),
  );

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="border-b bg-card lg:sticky lg:top-0 lg:max-h-[calc(100dvh-3.5rem)] lg:overflow-y-auto lg:border-r lg:border-b-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 lg:pt-4">
          <Button
            asChild
            variant="ghost"
            className="px-2 text-muted-foreground"
          >
            <Link to="/">
              <ArrowLeft aria-hidden="true" />
              サイトに戻る
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="px-2 lg:hidden"
            aria-expanded={expanded}
            aria-controls="dashboard-menu"
            onClick={() => setExpanded(!expanded)}
          >
            <span className="sr-only">管理メニュー</span>
            {current?.label ?? "ダッシュボード"}
            <ChevronDown
              aria-hidden="true"
              className={expanded ? "rotate-180" : ""}
            />
          </Button>
        </div>
        <div
          id="dashboard-menu"
          className={expanded ? "block" : "hidden lg:block"}
        >
          <nav
            aria-label="ダッシュボード"
            className="flex flex-col gap-1 border-t p-3"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                activeOptions={{ exact: item.href === "/dashboard" }}
                aria-current={current === item ? "page" : undefined}
                onClick={() => setExpanded(false)}
                className="flex min-h-10 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
              >
                <item.icon aria-hidden="true" className="size-5" />
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-[1118px] p-4 sm:p-6">
        {children}
      </main>
    </div>
  );
};

export default DashboardLayout;
