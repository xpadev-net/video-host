import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ChevronRight,
  Film,
  Library,
  Link2,
  ListVideo,
  Upload,
} from "lucide-react";
import { useRef, useState } from "react";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { Button } from "@/components/ui/button";
import { PageHeader, PageState } from "@/components/ui/page";
import { useAuthConfig } from "@/hooks/useAuthConfig";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/_app/dashboard/")({
  head: () => ({ meta: [{ title: "ダッシュボード" }] }),
  component: DashboardPage,
});

const shortcuts = [
  { to: "/dashboard/videos", label: "動画を管理", icon: Film },
  { to: "/dashboard/series/new", label: "シリーズを作成", icon: Library },
  {
    to: "/dashboard/playlists/new",
    label: "プレイリストを作成",
    icon: ListVideo,
  },
] as const;

function DashboardPage() {
  const { data: user, isLoading } = useSelf();
  const { authConfig } = useAuthConfig();
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState("");
  const linkPending = useRef(false);

  const handleLinkSso = async () => {
    if (
      !authConfig?.accountLinkingEnabled ||
      !authConfig.ssoProviderId ||
      linkPending.current
    )
      return;
    linkPending.current = true;
    setLinking(true);
    setLinkError("");
    try {
      const { error } = await authClient.linkSocial({
        provider: authConfig.ssoProviderId,
        callbackURL: new URL("/auth/link", window.location.origin).href,
        errorCallbackURL: new URL(
          "/auth/link?error=link_failed",
          window.location.origin,
        ).href,
      });
      if (error) throw new Error(error.message);
    } catch {
      setLinkError("SSO連携を開始できませんでした。もう一度お試しください");
      linkPending.current = false;
      setLinking(false);
    }
  };

  if (isLoading) {
    return <DashboardLoading />;
  }

  if (!user) {
    return (
      <PageState
        title="ログインが必要です"
        action={
          <Button asChild>
            <Link to="/login" search={{ callback: "/dashboard" }}>
              ログイン
            </Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <PageHeader
        title="ダッシュボード"
        action={
          <Button asChild>
            <Link to="/dashboard/videos/new">
              <Upload aria-hidden="true" />
              動画をアップロード
            </Link>
          </Button>
        }
      />
      <p className="mb-4 wrap-anywhere text-muted-foreground">
        ようこそ、{user.name}さん
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {shortcuts.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="group flex items-center gap-3 rounded-lg border bg-card p-4 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-2 md:flex-col md:items-start md:gap-6 md:p-5"
          >
            <Icon aria-hidden="true" className="size-6 shrink-0" />
            <span className="flex flex-1 items-center justify-between gap-2 md:w-full">
              {label}
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground"
              />
            </span>
          </Link>
        ))}
      </div>
      {authConfig?.accountLinkingEnabled && authConfig.ssoProviderId && (
        <div className="mt-6 border-t pt-6">
          <Button
            variant="outline"
            type="button"
            className="h-auto max-w-full whitespace-normal wrap-anywhere"
            onClick={handleLinkSso}
            disabled={linking}
          >
            <Link2 aria-hidden="true" />
            {linking ? "連携中..." : `${authConfig.ssoDisplayName}と連携`}
          </Button>
          {linkError && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {linkError}
            </p>
          )}
        </div>
      )}
    </>
  );
}
