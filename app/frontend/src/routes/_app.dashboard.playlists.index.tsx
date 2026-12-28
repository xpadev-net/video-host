import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { ListVideo, Plus } from "lucide-react";
import { type SetStateAction, useCallback, useEffect, useState } from "react";
import {
  selectedAccountIdAtom,
  selectedProfileIdAtom,
} from "@/atoms/SelectedAccount";
import { useManagementLinks } from "@/components/Admin/ManagedLink";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { PaginationControls } from "@/components/Dashboard/PaginationControls";
import { useConfirm, useNotify } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { PageHeader, PageState } from "@/components/ui/page";
import { useMyPlaylists } from "@/hooks/useDashboard";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";
import { visibility2str } from "@/utils/visibility2str";

export const Route = createFileRoute("/_app/dashboard/playlists/")({
  head: () => ({ meta: [{ title: "プレイリスト管理" }] }),
  component: PlaylistsPage,
});

export function PlaylistsPage() {
  const links = useManagementLinks("playlists");
  const { data: user, isLoading: isUserLoading } = useSelf();
  const { data: authSession } = authClient.useSession();
  const sessionUserId = authSession?.user.id;
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);
  const [pagination, setPagination] = useState({
    accountId: selectedAccountId,
    profileId: selectedProfileId,
    sessionUserId,
    page: 1,
  });
  useEffect(() => {
    setPagination({
      accountId: selectedAccountId,
      profileId: selectedProfileId,
      sessionUserId,
      page: 1,
    });
  }, [selectedAccountId, selectedProfileId, sessionUserId]);
  const page =
    pagination.accountId === selectedAccountId &&
    pagination.profileId === selectedProfileId &&
    pagination.sessionUserId === sessionUserId
      ? pagination.page
      : 1;
  const setPage = useCallback(
    (nextPage: SetStateAction<number>) => {
      setPagination((current) => {
        const currentPage =
          current.accountId === selectedAccountId &&
          current.profileId === selectedProfileId &&
          current.sessionUserId === sessionUserId
            ? current.page
            : 1;
        return {
          accountId: selectedAccountId,
          profileId: selectedProfileId,
          sessionUserId,
          page:
            typeof nextPage === "function" ? nextPage(currentPage) : nextPage,
        };
      });
    },
    [selectedAccountId, selectedProfileId, sessionUserId],
  );
  const {
    data: playlistsData,
    error,
    isLoading,
    mutate,
  } = useMyPlaylists(page);
  const confirm = useConfirm();
  const notify = useNotify();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const handleDelete = async (id: string) => {
    const profileId = selectedProfileId;
    if (
      !(await confirm({
        title: "プレイリストを削除しますか？",
        description: "削除したプレイリストは元に戻せません。",
        confirmLabel: "削除",
        destructive: true,
      }))
    )
      return;
    setDeletingId(id);
    try {
      const res = await client.api.v4.playlists[":playlist"].$delete(
        { param: { playlist: id } },
        { headers: { "X-Profile-Id": profileId ?? "" } },
      );

      if (!res.ok) {
        throw new Error("Failed to delete");
      }

      if (playlists.length === 1 && page > 1) setPage((current) => current - 1);
      else mutate();
    } catch {
      notify("削除に失敗しました");
    } finally {
      setDeletingId(null);
    }
  };

  if (isUserLoading) return <DashboardLoading />;
  if (!user) return <PageState title="ログインしてください" />;

  const playlists = playlistsData?.items || [];

  return (
    <div>
      <PageHeader
        title="プレイリスト管理"
        action={
          <Button asChild>
            <Link {...links.create}>
              <Plus aria-hidden="true" />
              新規作成
            </Link>
          </Button>
        }
      />

      {error ? (
        <PageState
          alert
          title="プレイリストを読み込めませんでした"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => void mutate()}
                type="button"
              >
                再試行
              </Button>
              {page > 1 && (
                <Button
                  variant="outline"
                  onClick={() => setPage(page - 1)}
                  type="button"
                >
                  前のページへ戻る
                </Button>
              )}
            </div>
          }
        />
      ) : isLoading ? (
        <DashboardLoading />
      ) : playlists.length === 0 ? (
        <PageState
          icon={<ListVideo aria-hidden="true" />}
          title="プレイリストがありません"
          action={
            <Button variant="outline" asChild>
              <Link {...links.create}>最初のプレイリストを作成</Link>
            </Button>
          }
        />
      ) : (
        <div className="management-list">
          {playlists.map((playlist) => (
            <div key={playlist.id} className="management-item">
              <div className="management-info">
                <h2>{playlist.title}</h2>
                <div className="management-meta">
                  <span className="management-badge">
                    {visibility2str(playlist.visibility)}
                  </span>
                  <span>{playlist.movies?.length || 0}本の動画</span>
                </div>
              </div>
              <div className="management-actions">
                <Button asChild size="sm" variant="outline">
                  <Link {...links.edit(playlist.id)}>編集</Link>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleDelete(playlist.id)}
                  disabled={deletingId === playlist.id}
                  variant="ghost"
                  size="sm"
                  className="management-delete"
                >
                  {deletingId === playlist.id ? "削除中..." : "削除"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!error && playlistsData?.pagination && (
        <PaginationControls
          onPageChange={setPage}
          page={page}
          totalCount={playlistsData.pagination.totalCount}
          totalPages={playlistsData.pagination.totalPages}
        />
      )}
    </div>
  );
}
