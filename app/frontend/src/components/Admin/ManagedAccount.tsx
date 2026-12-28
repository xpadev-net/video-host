import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useAtom, useAtomValue, useStore } from "jotai";
import { ArrowLeft } from "lucide-react";
import { Fragment, type ReactNode, useLayoutEffect, useRef } from "react";
import { SWRConfig } from "swr";
import {
  adminModeAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { CreateProfileForm } from "@/components/Dashboard/AccountSwitcher";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { Button } from "@/components/ui/button";
import { PageState } from "@/components/ui/page";
import { useAccountDetail } from "@/hooks/useDashboard";
import { useProfiles } from "@/hooks/useProfiles";

type Props = { accountId: string; requested?: string; children: ReactNode };

export function ManagedAccount({ accountId, requested, children }: Props) {
  const { data: account, error, mutate } = useAccountDetail(accountId);
  const store = useStore();
  const current = useAtomValue(selectedAccountIdAtom);
  const verified = account?.id === accountId;
  useLayoutEffect(() => {
    if (!verified || !store.get(adminModeAtom)) return;
    store.set(selectedAccountIdAtom, accountId);
    return () => {
      if (
        store.get(adminModeAtom) &&
        store.get(selectedAccountIdAtom) === accountId
      )
        store.set(selectedAccountIdAtom, null);
    };
  }, [store, accountId, verified]);
  if (account === null || (!account && error) || (account && !verified))
    return (
      <PageState
        alert
        title="アカウントを確認できません"
        action={
          <>
            <Button asChild variant="outline">
              <Link to="/admin/accounts">アカウント一覧へ</Link>
            </Button>
            <Button onClick={() => void mutate()}>再試行</Button>
          </>
        }
      />
    );
  if (!account || current !== accountId) return <DashboardLoading />;
  return (
    <SWRConfig key={accountId} value={{ provider: () => new Map() }}>
      <ManagedProfiles
        accountId={accountId}
        name={account.name}
        requested={requested}
      >
        {children}
      </ManagedProfiles>
    </SWRConfig>
  );
}

const sections = [
  ["profiles", "プロフィール"],
  ["videos", "動画"],
  ["series", "シリーズ"],
  ["playlists", "プレイリスト"],
  ["invitations", "招待"],
] as const;

function ManagedProfiles({
  accountId,
  name,
  requested,
  children,
}: Props & { name: string }) {
  const { data: profiles, error, mutate } = useProfiles();
  const [selected, setSelected] = useAtom(selectedProfileIdAtom);
  const locked = useAtomValue(uploadSelectionLockedAtom);
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const active = profiles?.find((p) => p.id === selected);
  const target = profiles?.find((p) =>
    requested === undefined ? p.isDefault : p.id === requested,
  );
  const previous = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    if (!profiles || locked) return;
    // Creation selects the new profile in the shared form. Record it in the URL
    // only if this wasn't a history traversal to another profile.
    if (active && previous.current === requested && selected !== requested) {
      void navigate({ to: ".", search: { profile: active.id }, replace: true });
      return;
    }
    previous.current = requested;
    if (!requested && target) {
      void navigate({ to: ".", search: { profile: target.id }, replace: true });
      return;
    }
    if ((target?.id ?? null) !== selected) setSelected(target?.id ?? null);
  }, [
    active,
    locked,
    navigate,
    profiles,
    requested,
    selected,
    setSelected,
    target,
  ]);
  const ready = active && active.id === requested;
  return (
    <>
      <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-3 border-b bg-background py-3">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-xs text-muted-foreground">管理対象</p>
          <p className="truncate font-semibold" title={name}>
            {name}
          </p>
          <p
            className="truncate text-xs text-muted-foreground"
            title={accountId}
          >
            {accountId}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/accounts/$accountId" params={{ accountId }}>
            <ArrowLeft aria-hidden="true" />
            詳細へ戻る
          </Link>
        </Button>
        {profiles?.length ? (
          <label className="flex w-full min-w-0 flex-col gap-1 text-xs text-muted-foreground sm:order-first sm:w-64">
            操作中のプロフィール
            <select
              className="account-switcher-select"
              disabled={locked}
              value={active?.id ?? ""}
              onChange={(event) => {
                if (locked) return;
                const profile = event.target.value;
                if (pathname.endsWith("/edit")) {
                  void navigate({
                    to: "/admin/accounts/$accountId/manage/profiles",
                    params: { accountId },
                    search: { profile },
                  });
                } else void navigate({ to: ".", search: { profile } });
              }}
            >
              <option value="" disabled>
                プロフィールを選択
              </option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} @{p.username}
                  {p.isDefault ? "（既定）" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {error && (
        <div role="alert" className="management-error mb-4">
          プロフィールを読み込めませんでした
          <Button variant="outline" onClick={() => void mutate()}>
            再試行
          </Button>
        </div>
      )}
      {!profiles ? (
        !error && <DashboardLoading />
      ) : profiles.length === 0 && !locked ? (
        <section className="management-editor management-form">
          <h1 className="text-lg font-semibold">最初のプロフィールを作成</h1>
          <CreateProfileForm />
        </section>
      ) : !ready && !locked ? (
        target ? (
          <DashboardLoading />
        ) : (
          <PageState
            title="操作するプロフィールを選択してください"
            description={
              requested
                ? "指定されたプロフィールはこのアカウントにありません。"
                : undefined
            }
          />
        )
      ) : (
        <>
          <nav
            aria-label="管理対象のコンテンツ"
            className="mb-6 flex gap-1 overflow-x-auto text-xs sm:text-sm"
          >
            {sections.map(([section, label]) => (
              <Link
                key={section}
                ref={(node) => {
                  if (
                    node &&
                    node.getAttribute("aria-current") === "page" &&
                    node.parentElement
                  )
                    node.parentElement.scrollLeft = Math.max(
                      0,
                      node.offsetLeft - node.parentElement.offsetLeft - 8,
                    );
                }}
                to={`/admin/accounts/$accountId/manage/${section}`}
                params={{ accountId }}
                search={{ profile: selected ?? undefined }}
                className="shrink-0 whitespace-nowrap rounded-md px-1.5 py-2 text-muted-foreground sm:px-3 hover:bg-accent aria-[current=page]:bg-secondary aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
              >
                {label}
              </Link>
            ))}
          </nav>
          <Fragment key={selected}>{children}</Fragment>
        </>
      )}
    </>
  );
}
