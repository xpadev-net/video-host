import {
  createFileRoute,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import NProgress from "nprogress";
import { useEffect, useLayoutEffect } from "react";
import { SWRConfig } from "swr";
import { restoreLoginAtom, selectionAtom } from "@/atoms/SelectedAccount";
import { App } from "@/components/App";
import { PipPlayer } from "@/components/Player/PipPlayer";
import { PortalPlayer } from "@/components/Player/PortalPlayer";
import { ProfileChangeWatcher } from "@/components/Player/ProfileChangeWatcher";
import { ProfileSelectionGate } from "@/components/ProfileSelectionGate";
import { authClient } from "@/lib/auth-client";

NProgress.configure({
  showSpinner: false,
  minimum: 0.1,
  easing: "ease",
  speed: 200,
});

export const Route = createFileRoute("/_app")({
  component: AppLayout,
});

function AppLayout() {
  const { data: session, isPending } = authClient.useSession();
  const login = session?.session.id ?? null;
  const restore = useSetAtom(restoreLoginAtom);
  const selection = useAtomValue(selectionAtom);
  useLayoutEffect(() => {
    if (!isPending) restore(login);
  }, [login, isPending, restore]);
  const isLoading = useRouterState({ select: (state) => state.isLoading });

  useEffect(() => {
    if (isLoading) {
      NProgress.start();
    } else {
      NProgress.done();
    }

    return () => {
      NProgress.done();
    };
  }, [isLoading]);

  return (
    <>
      <ProfileChangeWatcher />
      {!isPending && !selection.admin && selection.login === login && (
        <SWRConfig
          key={JSON.stringify(selection)}
          value={{ provider: () => new Map() }}
        >
          <App>
            <ProfileSelectionGate>
              <Outlet />
            </ProfileSelectionGate>
            <PipPlayer />
            <PortalPlayer />
          </App>
        </SWRConfig>
      )}
    </>
  );
}
