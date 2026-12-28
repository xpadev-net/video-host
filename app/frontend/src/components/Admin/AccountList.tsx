import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page";
import { systemRequest } from "@/hooks/useDashboard";
import { client } from "@/lib/client";
import { AccountSearch } from "./AccountSearch";

export function AccountList() {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const { mutate } = useSWRConfig();
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const username = String(form.get("username")).trim();
    if (!name || !username) {
      setError("表示名とユーザー名を入力してください。");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await client.api.v4.accounts.$post(
        { json: { name, username } },
        systemRequest,
      );
      if (!res.ok) throw new Error();
      const { data } = await res.json();
      void mutate(
        (key) => Array.isArray(key) && key[0] === "admin-accounts",
        undefined,
        { revalidate: true },
      );
      setCreating(false);
      await navigate({
        to: "/admin/accounts/$accountId",
        params: { accountId: data.id },
      });
    } catch {
      setError(
        "アカウントを作成できませんでした。ユーザー名の重複や入力内容をご確認ください。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader
        title="アカウント管理"
        action={
          <Button
            type="button"
            disabled={busy}
            aria-expanded={creating}
            aria-controls="new-account"
            onClick={() => {
              setCreating(!creating);
              setError("");
            }}
          >
            {creating ? (
              "キャンセル"
            ) : (
              <>
                <Plus aria-hidden="true" />
                新規作成
              </>
            )}
          </Button>
        }
      />
      {creating && (
        <form
          id="new-account"
          className="management-form mb-6"
          onSubmit={create}
        >
          <h2 className="text-lg font-semibold">
            アカウントと最初のプロフィールを作成
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="management-field">
              <label htmlFor="account-name">表示名</label>
              <Input
                name="name"
                id="account-name"
                required
                maxLength={191}
                disabled={busy}
              />
            </div>
            <div className="management-field">
              <label htmlFor="account-username">ユーザー名</label>
              <Input
                name="username"
                id="account-username"
                required
                pattern="[A-Za-z0-9_\-]{3,32}"
                maxLength={32}
                title="半角英数字、ハイフン、アンダースコアで3〜32文字"
                disabled={busy}
              />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="self-start" disabled={busy}>
            {busy ? "作成中…" : "作成"}
          </Button>
        </form>
      )}
      <AccountSearch
        action={(account) => (
          <Button asChild variant="outline" size="sm">
            <Link
              to="/admin/accounts/$accountId"
              params={{ accountId: account.id }}
              aria-label={`${account.name}（${account.id}）の詳細`}
            >
              詳細
              <ChevronRight aria-hidden="true" />
            </Link>
          </Button>
        )}
      />
    </>
  );
}
