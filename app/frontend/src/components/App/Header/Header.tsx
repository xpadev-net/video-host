import { useSyncExternalStore } from "react";
import { DesktopHeader } from "@/components/App/Header/DesktopHeader";
import { MobileHeader } from "@/components/App/Header/MobileHeader";
import { useIsMobile } from "@/libraries/isMobile";

type props = {
  className?: string;
};

const subscribeWidth = (notify: () => void) => {
  const narrow = window.matchMedia("(max-width: 767px)");
  narrow.addEventListener("change", notify);
  return () => narrow.removeEventListener("change", notify);
};

const Header = ({ className }: props) => {
  const isMobile = useIsMobile();
  const narrow = useSyncExternalStore(
    subscribeWidth,
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
  if (isMobile || narrow) return <MobileHeader className={className} />;
  return <DesktopHeader className={className} />;
};

export { Header };
