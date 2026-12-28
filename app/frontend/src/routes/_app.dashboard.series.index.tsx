import { createFileRoute, Link } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { Library, Plus } from "lucide-react";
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
import { useMySeries } from "@/hooks/useDashboard";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";
import { visibility2str } from "@/utils/visibility2str";

export const Route = createFileRoute("/_app/dashboard/series/")({
  head: () => ({ meta: [{ title: "シリーズ管理" }] }),
  component: SeriesPage,
});

export function SeriesPage() {
  const links = useManagementLinks("series");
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
  const { data: seriesData, error, isLoading, mutate } = useMySeries(page);
  const confirm = useConfirm();
  const notify = useNotify();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const handleDelete = async (id: string) => {
    const profileId = selectedProfileId;
    if (
      !(await confirm({
        title: "シリーズを削除しますか？",
        description: "シリーズ内の動画は削除されません。",
        confirmLabel: "削除",
        destructive: true,
      }))
    )
      return;

    setDeletingId(id);
    try {
      const res = await client.api.v4.series[":series"].$delete(
        { param: { series: id } },
        { headers: { "X-Profile-Id": profileId ?? "" } },
      );

      if (!res.ok) {
        throw new Error("Failed to delete");
      }

      if (seriesList.length === 1 && page > 1)
        setPage((current) => current - 1);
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

  const seriesList = seriesData?.items || [];

  return (
    <div>
      <PageHeader
        title="シリーズ管理"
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
          title="シリーズを読み込めませんでした"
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
      ) : seriesList.length === 0 ? (
        <PageState
          icon={<Library aria-hidden="true" />}
          title="シリーズがありません"
          action={
            <Button variant="outline" asChild>
              <Link {...links.create}>最初のシリーズを作成</Link>
            </Button>
          }
        />
      ) : (
        <div className="management-list">
          {seriesList.map((series) => (
            <div key={series.id} className="management-item">
              <div className="management-info">
                <h2>{series.title}</h2>
                <div className="management-meta">
                  <span className="management-badge">
                    {visibility2str(series.visibility)}
                  </span>
                  <span>{series.movies?.length || 0}本の動画</span>
                </div>
              </div>
              <div className="management-actions">
                <Button asChild size="sm" variant="outline">
                  <Link {...links.edit(series.id)}>編集</Link>
                </Button>
                <Button
                  type="button"
                  onClick={() => handleDelete(series.id)}
                  disabled={deletingId === series.id}
                  variant="ghost"
                  size="sm"
                  className="management-delete"
                >
                  {deletingId === series.id ? "削除中..." : "削除"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      {!error && seriesData?.pagination && (
        <PaginationControls
          onPageChange={setPage}
          page={page}
          totalCount={seriesData.pagination.totalCount}
          totalPages={seriesData.pagination.totalPages}
        />
      )}
    </div>
  );
}
