import "@/styles/global.css";
import "@/styles/nprogress.css";

import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { CircleAlert, House, LoaderCircle, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PageState } from "@/components/ui/page";
import { SiteName } from "@/contexts/env";
import { Providers } from "@/providers";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: SiteName },
      {
        name: "description",
        content: "自分だけの動画ライブラリを楽しめるメディアサーバー",
      },
    ],
    links: [{ rel: "icon", href: "/favicon.ico" }],
  }),
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
  pendingComponent: PendingPage,
  component: RootComponent,
  shellComponent: RootDocument,
});

function RootComponent() {
  return <Outlet />;
}

function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <PageState
        standalone
        icon={
          <span className="block text-8xl font-bold tracking-tighter text-foreground/20 sm:text-9xl">
            404
          </span>
        }
        title="ページが見つかりません"
        description="お探しのページは移動または削除された可能性があります。"
        action={
          <Button asChild>
            <a href="/">
              <House aria-hidden="true" />
              ホームへ戻る
            </a>
          </Button>
        }
      />
    </main>
  );
}

function ErrorPage() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <PageState
        standalone
        alert
        icon={<CircleAlert className="size-12" />}
        title="エラーが発生しました"
        description="ページを再読み込みしてください。"
        action={
          <Button type="button" onClick={() => window.location.reload()}>
            <RotateCw aria-hidden="true" />
            再読み込み
          </Button>
        }
      />
    </main>
  );
}

function PendingPage() {
  return (
    <main
      className="flex min-h-dvh items-center justify-center gap-2 text-sm text-muted-foreground"
      aria-live="polite"
    >
      <LoaderCircle
        aria-hidden="true"
        className="size-5 motion-safe:animate-spin"
      />
      読み込み中...
    </main>
  );
}

function RootDocument({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ja" suppressHydrationWarning>
      <head>
        <script src="/theme-init.js" />
        <HeadContent />
      </head>
      <body>
        <Providers>{children}</Providers>
        <Scripts />
      </body>
    </html>
  );
}
