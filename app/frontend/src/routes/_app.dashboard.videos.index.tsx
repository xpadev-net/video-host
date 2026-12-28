import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { Film, Plus } from "lucide-react";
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
import { useMyMovies } from "@/hooks/useDashboard";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";
import { time2str } from "@/libraries/time";
import { visibility2str } from "@/utils/visibility2str";

export const Route = createFileRoute("/_app/dashboard/videos/")({
  head: () => ({ meta: [{ title: "動画管理" }] }),
  component: VideosPage,
});

export function VideosPage() {
  const links = useManagementLinks("videos");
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
  const { data: moviesData, error, isLoading, mutate } = useMyMovies(page);
  const confirm = useConfirm();
  const notify = useNotify();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const handleDelete = async (id: string) => {
    const profileId = selectedProfileId;
    if (
      !(await confirm({
        title: "動画を削除しますか？",
        description: "削除した動画は元に戻せません。",
        confirmLabel: "削除",
        destructive: true,
      }))
    )
      return;

    setDeletingId(id);
    try {
      const res = await client.api.v4.movies[":movie"].$delete(
        { param: { movie: id } },
        { headers: { "X-Profile-Id": profileId ?? "" } },
      );

      if (!res.ok) {
        throw new Error("Failed to delete");
      }

      if (movies.length === 1 && page > 1) setPage((current) => current - 1);
      else mutate();
    } catch (_err) {
      notify("削除に失敗しました");
    } finally {
      setDeletingId(null);
    }
  };

  if (isUserLoading) {
    return <DashboardLoading />;
  }

  if (!user) {
    return <PageState title="ログインしてください" />;
  }

  const movies = moviesData?.items || [];
  const exactPagination =
    moviesData?.pagination && "totalCount" in moviesData.pagination
      ? moviesData.pagination
      : undefined;

  return (
    <div>
      <PageHeader
        title="動画管理"
        action={
          <Button asChild>
            <Link {...links.create}>
              <Plus aria-hidden="true" />
              新規アップロード
            </Link>
          </Button>
        }
      />

      {error ? (
        <PageState
          alert
          title="動画を読み込めませんでした"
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
      ) : movies.length === 0 ? (
        <PageState
          icon={<Film aria-hidden="true" />}
          title="動画がありません"
          action={
            <Button variant="outline" asChild>
              <Link {...links.create}>最初の動画をアップロード</Link>
            </Button>
          }
        />
      ) : (
        <div className="management-list">
          {movies.map((movie) => (
            <div key={movie.id} className="management-item">
              <div className="aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-muted sm:w-40">
                {movie.thumbnailUrl ? (
                  <img
                    src={movie.thumbnailUrl}
                    alt={movie.title}
                    width="160"
                    height="90"
                    className="size-full object-cover"
                  />
                ) : (
                  <div className="flex size-full items-center justify-center text-muted-foreground">
                    <Film aria-hidden="true" />
                  </div>
                )}
              </div>
              <div className="management-info">
                <h2>{movie.title}</h2>
                <div className="management-meta">
                  <span className="management-badge">
                    {visibility2str(movie.visibility)}
                  </span>
                  {movie.variants?.[0]?.status === "UPLOADING" && (
                    <span className="management-badge">アップロード中</span>
                  )}
                  {movie.variants?.[0]?.status === "PROCESSING" && (
                    <span className="management-badge">エンコード中</span>
                  )}
                  {movie.variants?.[0]?.status === "FAILED" && (
                    <span className="management-badge text-destructive">
                      エンコード失敗
                    </span>
                  )}
                  {movie.variants?.[0]?.status === "READY" && (
                    <span className="tabular-nums">
                      {time2str(movie.duration)}
                    </span>
                  )}
                </div>
              </div>
              <div className="management-actions">
                <Button asChild size="sm" variant="outline">
                  <Link {...links.edit(movie.id)}>編集</Link>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleDelete(movie.id)}
                  disabled={deletingId === movie.id}
                  variant="ghost"
                  size="sm"
                  className="management-delete"
                >
                  {deletingId === movie.id ? "削除中..." : "削除"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!error && exactPagination && (
        <PaginationControls
          onPageChange={setPage}
          page={page}
          totalCount={exactPagination.totalCount}
          totalPages={exactPagination.totalPages}
        />
      )}
    </div>
  );
}
