import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Film, UserRound } from "lucide-react";
import { useState } from "react";
import { useSWRConfig } from "swr";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { useConfirm, useNotify } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { PageHeader, PageState } from "@/components/ui/page";
import { useAccount } from "@/hooks/useAccount";
import { systemRequest, useAccountDetail } from "@/hooks/useDashboard";
import { client } from "@/lib/client";

export function AccountDetail({ accountId }: { accountId: string }) {
  const { data, error, mutate } = useAccountDetail(accountId);
  const { data: me } = useAccount();
  const { mutate: invalidate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const notify = useNotify();
  const navigate = useNavigate();
  const back = (
    <Button asChild variant="ghost" size="sm" className="mb-4">
      <Link to="/admin/accounts">
        <ArrowLeft aria-hidden="true" />
        アカウント一覧
      </Link>
    </Button>
  );
  if (data === null)
    return (
      <>
        {back}
        <PageState alert title="アカウントが見つかりません" />
      </>
    );
  const warning = (
    <PageState
      alert
      title="アカウントを読み込めませんでした"
      action={
        <Button type="button" variant="outline" onClick={() => void mutate()}>
          再試行
        </Button>
      }
    />
  );
  if (!data)
    return error ? (
      <>
        {back}
        {warning}
      </>
    ) : (
      <DashboardLoading />
    );
  async function remove() {
    if (
      !data ||
      busy ||
      !(await confirm({
        title: "アカウントを削除しますか？",
        description: `${data.name}（${data.id}）とすべてのプロフィールを削除します。この操作は取り消せません。`,
        confirmLabel: "削除",
        destructive: true,
      }))
    )
      return;
    setBusy(true);
    try {
      const result = await client.api.v4.accounts[":id"].$delete(
        { param: { id: accountId } },
        systemRequest,
      );
      if (!result.ok) throw new Error();
      await mutate(null, { revalidate: false });
      // Purge SWR’s deduped requests as well as the data so an immediate
      // return to the unmounted directory fetches a fresh page.
      await invalidate(
        (key) => Array.isArray(key) && key[0] === "admin-accounts",
        undefined,
        { revalidate: true },
      );
      notify("アカウントを削除しました", "success");
      await navigate({ to: "/admin/accounts", replace: true });
    } catch {
      notify("削除できませんでした。投稿が残っていないかご確認ください。");
    } finally {
      setBusy(false);
    }
  }
  const params = { accountId: data.id };
  return (
    <div className="management-editor">
      {back}
      <PageHeader
        title={data.name}
        action={
          data.role === "ADMIN" && (
            <span className="management-badge">管理者</span>
          )
        }
      />
      <p className="-mt-4 mb-6 text-sm text-muted-foreground">
        ID {data.id} · 作成日{" "}
        {new Date(data.createdAt).toLocaleDateString("ja-JP")}
      </p>
      {error && warning}
      <div className="mb-6 flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/admin/accounts/$accountId/manage/profiles" params={params}>
            <UserRound aria-hidden="true" />
            プロフィール管理
          </Link>
        </Button>
        {data.profiles.length > 0 && (
          <Button variant="outline" asChild>
            <Link to="/admin/accounts/$accountId/manage/videos" params={params}>
              <Film aria-hidden="true" />
              動画管理
            </Link>
          </Button>
        )}
      </div>
      <h2 className="mb-3 text-lg font-semibold">
        プロフィール（{data.profiles.length}件）
      </h2>
      {data.profiles.length ? (
        <ul className="divide-y rounded-lg border bg-card">
          {data.profiles.map((profile) => (
            <li
              key={profile.id}
              className="flex items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <p className="font-medium">{profile.name}</p>
                <p className="text-sm text-muted-foreground">
                  @{profile.username}
                </p>
              </div>
              <Button variant="outline" size="sm" asChild>
                <Link
                  to="/admin/accounts/$accountId/manage/profiles"
                  params={params}
                  search={{ profile: profile.id }}
                  aria-label={`@${profile.username} を管理`}
                >
                  管理
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <PageState
          title="プロフィールはありません"
          description="プロフィール管理から作成できます。"
        />
      )}
      {me && me.id !== data.id && (
        <div className="mt-8 border-t pt-6">
          <Button
            variant="outline"
            className="management-delete"
            disabled={busy}
            onClick={() => void remove()}
          >
            {busy ? "削除中…" : "アカウントを削除"}
          </Button>
        </div>
      )}
    </div>
  );
}
