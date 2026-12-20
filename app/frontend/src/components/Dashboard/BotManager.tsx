import { useAtomValue } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import useSWR from "swr";
import { adminModeAtom } from "@/atoms/SelectedAccount";
import { useConfirm } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/hooks/useAccount";
import { useAccounts } from "@/hooks/useDashboard";
import { client } from "@/lib/client";
import { DashboardLoading } from "./DashboardLoading";

const field =
  "block w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 mt-1";
const panel = "space-y-3 rounded-lg border border-border p-4";
const scopeLabels = [
  ["movie:read", "閲覧"],
  ["movie:upload", "投稿"],
  ["movie:update", "編集"],
] as const;

async function loadBots() {
  const response = await client.api.v4.bots.$get();
  // Discard the cached list on loss of access, even if a later retry fails.
  if ([401, 403].includes(response.status)) return null;
  if (!response.ok) throw new Error();
  return (await response.json()).data;
}

export function BotManager() {
  const { data: account } = useAccount();
  const admin = useAtomValue(adminModeAtom) && account?.role === "ADMIN";
  const { data, error, mutate } = useSWR(
    account ? ["bots", account.id, admin] : null,
    loadBots,
  );
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const bot = data?.bots.find((row) => row.id === selected) ?? data?.bots[0];

  const warning = (
    <div role="alert">
      Botを読み込めませんでした。
      <Button onClick={() => void mutate()}>再試行</Button>
    </div>
  );
  if (data === null || (!data && error)) return warning;
  if (!data) return <DashboardLoading />;
  return (
    <div className="mx-auto max-w-3xl space-y-5 text-sm [overflow-wrap:anywhere]">
      <h1 className="text-2xl font-bold">Bot管理</h1>
      <p>
        管理者は認証情報を発行し、許可した操作をBot名義で実行できます。個人のプロフィールにBotの閲覧権限は付与されません。
      </p>
      {error && warning}
      {admin && (
        <form
          className={panel}
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const values = new FormData(form);
            setBusy(true);
            setFailed(false);
            try {
              const response = await client.api.v4.bots.$post({
                json: {
                  name: String(values.get("name")),
                  username: String(values.get("username")),
                },
              });
              if (!response.ok) throw new Error();
              setSelected((await response.json()).data.id);
              form.reset();
              await mutate();
            } catch {
              setFailed(true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2 className="text-lg font-semibold">Botを作成</h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="min-w-0 flex-1">
              表示名
              <input className={field} name="name" maxLength={191} required />
            </label>
            <label className="min-w-0 flex-1">
              ユーザー名
              <input
                className={field}
                name="username"
                pattern="[a-zA-Z0-9_\-]{3,32}"
                title="半角英数字、ハイフン、アンダースコアで3〜32文字"
                required
              />
            </label>
            <Button type="submit" disabled={busy}>
              作成
            </Button>
          </div>
          {failed && (
            <p role="alert">
              作成できませんでした。ユーザー名などを確認してください。
            </p>
          )}
        </form>
      )}
      {bot ? (
        <>
          <label className="block">
            管理するBot
            <select
              className={field}
              disabled={busy}
              value={bot.id}
              onChange={(e) => setSelected(e.target.value)}
            >
              {data.bots.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name} @{row.username}
                </option>
              ))}
            </select>
          </label>
          <BotSettings
            key={bot.id}
            bot={bot}
            admin={admin}
            issuer={data.oidcIssuer}
            refresh={mutate}
            creatingBot={busy}
            pinBot={() => setSelected(bot.id)}
          />
        </>
      ) : (
        <p>管理できるBotはありません。</p>
      )}
    </div>
  );
}

type Bot = NonNullable<Awaited<ReturnType<typeof loadBots>>>["bots"][number];

function BotSettings({
  bot,
  admin,
  issuer,
  refresh,
  creatingBot,
  pinBot,
}: {
  bot: Bot;
  admin: boolean;
  issuer: string | null;
  refresh: () => Promise<unknown>;
  creatingBot: boolean;
  pinBot: () => void;
}) {
  const { data: accounts, error } = useAccounts(admin);
  const available = accounts?.filter(
    (a) => !bot.managers.some((m) => m.id === a.id),
  );
  const confirm = useConfirm();
  const [oidc, setOidc] = useState(false);
  // Open before the request so changing bot, profile or admin mode cannot
  // unmount the one-time result while it is being issued.
  const dialog = useRef<HTMLDialogElement>(null);
  const [secret, setSecret] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (secret !== null && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [secret]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const api = client.api.v4.bots[":botId"];
  const managers = api.managers[":accountId"];
  const param = { botId: bot.id };
  async function run(operation: () => Promise<Response>) {
    if (secret !== null || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await operation();
      if (!response.ok) throw new Error();
    } catch (error) {
      setSecret(null);
      setMessage(
        error instanceof DOMException && error.name === "TimeoutError"
          ? "発行がタイムアウトしました。一覧を再確認し、不要な認証情報は失効させてください。"
          : "操作に失敗しました。権限や入力内容、OIDCの登録状況を確認してください。",
      );
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  return (
    <>
      <section className={panel}>
        <h2 className="text-lg font-semibold">管理者</h2>
        {bot.managers.length === 0 && <p>管理者は未設定です。</p>}
        {bot.managers.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2">
            <span>
              {m.name} <small>{m.id}</small>
            </span>
            {admin && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  if (
                    await confirm({
                      title: "管理者を解除しますか？",
                      description:
                        "この管理者が発行したこのBotの認証情報はすべて失効します。",
                      confirmLabel: "解除",
                      destructive: true,
                    })
                  )
                    await run(() =>
                      managers.$delete({
                        param: { ...param, accountId: m.id },
                      }),
                    );
                }}
              >
                解除
              </Button>
            )}
          </div>
        ))}
        {admin && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const accountId = String(
                new FormData(e.currentTarget).get("accountId"),
              );
              void run(() => managers.$put({ param: { ...param, accountId } }));
            }}
          >
            <label className="min-w-0 flex-1">
              管理者を追加
              <select name="accountId" className={field} required>
                <option value="">アカウントを選択</option>
                {available?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.id})
                  </option>
                ))}
              </select>
            </label>
            <Button type="submit" disabled={busy || !available?.length}>
              追加
            </Button>
          </form>
        )}
        {admin && error && (
          <p role="alert">アカウントを読み込めませんでした。</p>
        )}
      </section>
      <form
        className={panel}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const values = new FormData(form);
          const scopes = scopeLabels
            .map(([scope]) => scope)
            .filter((s) => values.has(s));
          const expiry = new Date(String(values.get("expiry")));
          if (!scopes.length || !(expiry.getTime() > Date.now())) {
            setMessage("権限を1つ以上選び、将来の有効期限を指定してください。");
            return;
          }
          const shared = {
            name: String(values.get("name")),
            scopes,
            expiresAt: expiry.toISOString(),
          };
          if (creatingBot || busy || secret !== null) return;
          pinBot();
          if (!oidc) setSecret("");
          void run(async () => {
            const res = await api.credentials.$post(
              {
                param,
                json: oidc
                  ? {
                      ...shared,
                      kind: "OIDC",
                      subject: String(values.get("subject")),
                    }
                  : { ...shared, kind: "API_KEY" },
              },
              { init: { signal: AbortSignal.timeout(30000) } },
            );
            if (res.ok) {
              const { data } = await res.json();
              setSecret(data.apiKey ?? null);
              form.reset();
              setOidc(false);
            }
            return res;
          });
        }}
      >
        <h2 className="text-lg font-semibold">認証情報を発行</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            名前
            <input className={field} name="name" required maxLength={191} />
          </label>
          <label>
            認証方式
            <select
              className={field}
              value={oidc ? "OIDC" : "API_KEY"}
              onChange={(e) => setOidc(e.target.value === "OIDC")}
            >
              <option value="API_KEY">APIキー</option>
              <option value="OIDC" disabled={!issuer}>
                OIDC{!issuer && "（未設定）"}
              </option>
            </select>
          </label>
          {oidc && (
            <label>
              Subject（発行元 {issuer}）
              <input
                className={field}
                name="subject"
                required
                maxLength={512}
              />
            </label>
          )}
          <label>
            有効期限（現地時間）
            <input
              className={field}
              type="datetime-local"
              name="expiry"
              required
            />
          </label>
        </div>
        <fieldset>
          <legend>動画の権限</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {scopeLabels.map(([scope, label]) => (
              <label key={scope}>
                <input type="checkbox" name={scope} /> {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" disabled={creatingBot || busy || secret !== null}>
          {oidc ? "OIDCを登録" : "APIキーを発行"}
        </Button>
      </form>
      {secret !== null && (
        <dialog
          ref={dialog}
          aria-label="APIキーの発行"
          onCancel={(e) => e.preventDefault()}
          className="m-auto w-[min(28rem,calc(100vw-2rem))] space-y-3 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-xl backdrop:bg-black/60"
        >
          {secret ? (
            <>
              <p>
                @{bot.username}{" "}
                のAPIキーは一度だけ表示されます。閉じる前に安全な場所に保存してください。
              </p>
              <code className="block select-all break-all">{secret}</code>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSecret(null)}
              >
                閉じる
              </Button>
            </>
          ) : (
            <p role="status">APIキーを発行中…</p>
          )}
        </dialog>
      )}
      {message && <p role="alert">{message}</p>}
      <section className={panel}>
        <h2 className="text-lg font-semibold">認証情報一覧</h2>
        {bot.credentials.length === 0 && <p>認証情報はありません。</p>}
        {bot.credentials.map((c) => {
          const expired = new Date(c.expiresAt).getTime() <= Date.now();
          return (
            <div
              key={c.id}
              className="flex items-center justify-between gap-2 border-t py-3"
            >
              <div>
                <strong>{c.name}</strong> ·{" "}
                {c.kind === "API_KEY" ? "APIキー" : "OIDC"}
                {c.subject && (
                  <p>
                    {c.issuer} / {c.subject}
                  </p>
                )}
                <p>{Array.isArray(c.scopes) && c.scopes.join(" / ")}</p>
                <p>
                  {c.revokedAt ? "失効済み" : expired ? "期限切れ" : "有効期限"}{" "}
                  · {new Date(c.expiresAt).toLocaleString("ja-JP")}
                </p>
              </div>
              {!c.revokedAt && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: "認証情報を失効させますか？",
                        description: c.name,
                        confirmLabel: "失効",
                        destructive: true,
                      })
                    )
                      await run(() =>
                        api.credentials[":id"].$delete({
                          param: { ...param, id: c.id },
                        }),
                      );
                  }}
                >
                  失効
                </Button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
