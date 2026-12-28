import { useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Header } from "@/components/App/Header";
import { Sidebar } from "@/components/App/Sidebar";
import { OverlaySidebar } from "@/components/App/Sidebar/OverlaySidebar";
import { useIsMobile } from "@/libraries/isMobile";

type props = {
  children: ReactNode;
};

const App = ({ children }: props) => {
  const isMobile = useIsMobile();
  const dashboard = useRouterState({
    select: (state) =>
      state.matches.some((match) => match.routeId === "/_app/dashboard"),
  });

  return (
    <>
      <Header className="fixed top-0 left-0 h-14 w-screen bg-[var(--color-secondary-background)] z-[10000]" />
      <div
        className={
          dashboard
            ? "flex h-full pt-14"
            : `flex pt-14 w-screen h-full overflow-y-scroll ${isMobile ? "flex-col-reverse" : ""}`
        }
      >
        {dashboard ? (
          <div className="relative z-[10001]">
            <OverlaySidebar />
          </div>
        ) : (
          <div>
            <Sidebar />
          </div>
        )}
        <div className="flex-1 overflow-x-hidden">{children}</div>
      </div>
    </>
  );
};

export { App };
