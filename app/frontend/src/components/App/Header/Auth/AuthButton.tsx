import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { RESET } from "jotai/utils";
import { LogIn, LogOut } from "lucide-react";
import { useRef, useState } from "react";
import { useSWRConfig } from "swr";
import {
  PlayerConfigAtom,
  PlayerMutedAtom,
  PlayerPlaybackRateAtom,
  PlayerVolumeAtom,
  StopPlayerAtom,
} from "@/atoms/Player";
import { restoreLoginAtom, selectionAtom } from "@/atoms/SelectedAccount";
import { useNotify } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { useProfiles } from "@/hooks/useProfiles";
import { authClient } from "@/lib/auth-client";

const AuthButton = () => {
  const { data: session, isPending } = authClient.useSession();
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const restore = useSetAtom(restoreLoginAtom);
  const { profile, admin } = useAtomValue(selectionAtom);
  const { data: profiles } = useProfiles();
  const active = profiles?.find((row) => row.id === profile);
  const resetPlayerConfig = useSetAtom(PlayerConfigAtom);
  const resetMuted = useSetAtom(PlayerMutedAtom);
  const resetPlaybackRate = useSetAtom(PlayerPlaybackRateAtom);
  const resetVolume = useSetAtom(PlayerVolumeAtom);
  const stopPlayer = useSetAtom(StopPlayerAtom);
  const { mutate } = useSWRConfig();
  const signingOut = useRef(false);
  const [loading, setLoading] = useState(false);
  const notify = useNotify();

  const signOut = async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    setLoading(true);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error(error.message);
      stopPlayer();
      restore(null);
      resetPlayerConfig(RESET);
      resetMuted(RESET);
      resetPlaybackRate(RESET);
      resetVolume(RESET);
      await mutate(() => true, undefined, { revalidate: false });
      await navigate({ to: "/" });
    } catch {
      notify("ログアウトに失敗しました。もう一度お試しください");
    } finally {
      signingOut.current = false;
      setLoading(false);
    }
  };

  if (session) {
    return (
      <div className="flex items-center justify-end gap-1">
        <Link
          to="/dashboard"
          className="flex flex-col text-xs max-w-20 sm:max-w-28"
        >
          {admin && (
            <strong className="text-amber-700 dark:text-amber-400">
              管理モード
            </strong>
          )}
          <span className="truncate" title={active?.username}>
            {active ? `@${active.username}` : "プロフィール"}
          </span>
        </Link>
        <Button
          size="icon"
          variant="ghost"
          onClick={signOut}
          disabled={loading}
          aria-label="ログアウト"
          className="cursor-pointer"
        >
          <LogOut />
        </Button>
      </div>
    );
  }
  return (
    <Button
      variant="ghost"
      onClick={() => {
        void navigate({
          to: "/login",
          search: { callback: pathname || "/" },
        });
      }}
      size="icon"
      disabled={isPending}
      aria-label="ログイン"
      className="cursor-pointer"
    >
      <LogIn />
    </Button>
  );
};

export { AuthButton };
