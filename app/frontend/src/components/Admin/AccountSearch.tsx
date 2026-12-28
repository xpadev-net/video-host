import { Search } from "lucide-react";
import { type ReactNode, useState } from "react";
import useSWR from "swr";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { PaginationControls } from "@/components/Dashboard/PaginationControls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageState } from "@/components/ui/page";
import { useAccounts } from "@/hooks/useDashboard";

type Account = NonNullable<
  ReturnType<typeof useAccounts>["data"]
>["items"][number];

export function AccountSearch({
  action,
  searchOnly = false,
}: {
  action: (account: Account) => ReactNode;
  searchOnly?: boolean;
}) {
  // AdminGuard supplies a fresh cache per login. Only the directory should
  // remember its place after a detail visit, never the Bot candidate picker.
  const { data: previous, mutate: remember } = useSWR<{
    query: string;
    page: number;
  }>(searchOnly ? null : "admin-directory-position", null);
  const [draft, setDraft] = useState(previous?.query ?? "");
  const [query, setQuery] = useState(
    searchOnly ? null : (previous?.query ?? ""),
  );
  const [page, setPage] = useState(previous?.page ?? 1);
  function search(term: string | null, nextPage = 1) {
    setQuery(term);
    setPage(nextPage);
    if (!searchOnly && term !== null)
      void remember({ query: term, page: nextPage }, { revalidate: false });
  }
  const { data, error, mutate } = useAccounts(query, page);
  const totalPages = data ? Math.ceil(data.totalCount / data.limit) : 0;
  return (
    <div className="space-y-4">
      <search aria-label="アカウント検索">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const term = draft.trim();
            if (searchOnly && !term) return;
            search(term);
            if (query === term && page === 1) void mutate();
          }}
        >
          <div className="relative min-w-36 max-w-lg flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="アカウントを検索"
              placeholder="名前・ID・ユーザー名"
              className="pl-9"
              maxLength={191}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={searchOnly && !draft.trim()}
          >
            検索
          </Button>
          {(draft || query) && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                search(searchOnly ? null : "");
                setDraft("");
              }}
            >
              クリア
            </Button>
          )}
        </form>
      </search>
      {query !== null && (
        <>
          {(error || data === null) && (
            <PageState
              alert
              title="アカウントを読み込めませんでした"
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void mutate()}
                >
                  再試行
                </Button>
              }
            />
          )}
          {!error && data === undefined && <DashboardLoading />}
          {data && (
            <>
              <p
                role="status"
                className="text-sm text-muted-foreground wrap-anywhere"
              >
                {query && `「${query}」の検索結果 · `}
                {data.totalCount}件
              </p>
              {data.items.length ? (
                <ul className="divide-y rounded-lg border bg-card">
                  {data.items.map((account) => (
                    <li
                      key={account.id}
                      className="flex items-center gap-3 px-3 py-3 sm:gap-6 sm:px-5"
                    >
                      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="min-w-0 font-medium">
                            {account.name}
                          </span>
                          {account.role === "ADMIN" && (
                            <span className="management-badge">管理者</span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {account.id}
                        </p>
                        <p className="text-xs text-muted-foreground sm:hidden">
                          プロフィール {account.profileCount}件
                        </p>
                      </div>
                      <span className="hidden text-sm text-muted-foreground sm:block">
                        プロフィール {account.profileCount}件
                      </span>
                      {action(account)}
                    </li>
                  ))}
                </ul>
              ) : (
                <PageState
                  title={
                    data.totalCount
                      ? "このページにアカウントはありません"
                      : "該当するアカウントはありません"
                  }
                  action={
                    page > 1 && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => search(query)}
                      >
                        最初のページへ
                      </Button>
                    )
                  }
                />
              )}
              {page <= totalPages && (
                <PaginationControls
                  page={page}
                  totalPages={totalPages}
                  totalCount={data.totalCount}
                  onPageChange={(next) => search(query, next)}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
