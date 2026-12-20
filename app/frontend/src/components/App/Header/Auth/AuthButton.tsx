import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAtomValue, useSetAtom } from "jotai";
import { RESET } from "jotai/utils";
import {
  Check,
  LayoutDashboard,
  LogIn,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import {
  PlayerConfigAtom,
  PlayerMutedAtom,
  PlayerPlaybackRateAtom,
  PlayerVolumeAtom,
  StopPlayerAtom,
} from "@/atoms/Player";
import {
  adminModeAtom,
  restoreLoginAtom,
  selectedProfileIdAtom,
  selectionAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { useNotify } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/hooks/useAccount";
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
  const { data: account } = useAccount();
  const setAdmin = useSetAtom(adminModeAtom);
  const setProfile = useSetAtom(selectedProfileIdAtom);
  const locked = useAtomValue(uploadSelectionLockedAtom);
  const [open, setOpen] = useState(false);
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const trigger = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);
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
    const name = active?.name ?? session.user.name;
    const avatar = active?.avatarUrl;
    const item =
      "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-muted focus-visible:bg-muted disabled:cursor-not-allowed disabled:opacity-50";
    return (
      <div className="relative" ref={root}>
        <button
          ref={trigger}
          type="button"
          aria-label={`アカウントメニュー（${name}${admin ? "、管理モード" : ""}）`}
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen(!open)}
          className="relative mx-1 flex size-9 cursor-pointer items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {avatar && avatar !== failedAvatar ? (
            <img
              src={avatar}
              alt=""
              className="size-full rounded-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setFailedAvatar(avatar)}
            />
          ) : (
            (Array.from(name.trim())[0] ?? "?")
          )}
          {admin && (
            <span
              className="absolute -right-1 -bottom-1 rounded-full bg-amber-400 p-0.5 text-black"
              title="管理モード"
            >
              <ShieldCheck size={15} />
            </span>
          )}
        </button>
        {open && (
          <nav
            aria-label="アカウント"
            id={menuId}
            className="absolute right-0 top-full mt-2 max-h-[calc(100dvh-4rem)] w-76 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-border bg-background text-foreground shadow-xl"
          >
            <div className="border-b border-border px-5 py-4">
              <p className="truncate font-semibold">{name}</p>
              {active && (
                <p className="truncate text-sm text-muted-foreground">
                  @{active.username}
                  {active.isDefault ? " · 既定" : ""}
                </p>
              )}
            </div>
            {profiles && profiles.length > 0 && (
              <div className="border-b border-border p-2">
                <p className="px-3 py-1 text-xs text-muted-foreground">
                  {locked
                    ? "アップロード中は切り替えできません"
                    : "プロフィールの切り替え"}
                </p>
                {profiles.map((row) => (
                  <button
                    type="button"
                    className={item}
                    disabled={locked}
                    key={row.id}
                    aria-pressed={profile === row.id}
                    onClick={() => {
                      setOpen(false);
                      if (profile !== row.id) setProfile(row.id);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{row.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        @{row.username}
                        {row.isDefault ? " · 既定" : ""}
                      </span>
                    </span>
                    {profile === row.id && <Check size={18} />}
                  </button>
                ))}
              </div>
            )}
            <div className="p-2">
              {pathname !== "/dashboard" && pathname !== "/dashboard/" && (
                <Link
                  to="/dashboard"
                  activeOptions={{ exact: true }}
                  className={item}
                  onClick={() => setOpen(false)}
                >
                  <LayoutDashboard size={18} />
                  ダッシュボード
                </Link>
              )}
              {account?.role === "ADMIN" && (
                <button
                  type="button"
                  disabled={locked}
                  className={item}
                  aria-pressed={admin}
                  onClick={() => {
                    setOpen(false);
                    setAdmin(!admin);
                  }}
                >
                  <ShieldCheck size={18} />
                  管理モード
                  <span className="ml-auto text-xs">
                    {admin ? "オン" : "オフ"}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={item}
                onClick={signOut}
                disabled={loading}
              >
                <LogOut size={18} />
                ログアウト
              </button>
            </div>
          </nav>
        )}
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
