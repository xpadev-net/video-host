import { Link } from "@tanstack/react-router";
import type { InferResponseType } from "hono";
import { useAtom, useAtomValue } from "jotai";
import { type FC, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  adminModeAtom,
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { ProfileVisibilityEditor } from "@/components/Dashboard/ProfileVisibilityEditor";
import { useAccount } from "@/hooks/useAccount";
import { useAccounts } from "@/hooks/useDashboard";
import { useProfiles } from "@/hooks/useProfiles";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";

type Account = InferResponseType<
  (typeof client.api.v4)["accounts"]["$get"]
>["data"][number];

export const AccountSwitcher: FC = () => {
  const { data: user, mutate: mutateSelf } = useSelf();
  const { data: authSession } = authClient.useSession();
  const sessionUserId = authSession?.user.id;
  const { data: account } = useAccount();
  const [adminMode, setAdminMode] = useAtom(adminModeAtom);
  const canAdmin = account?.role === "ADMIN";
  const isAdmin = canAdmin && adminMode;
  const { data: accounts } = useAccounts(Boolean(isAdmin));
  const {
    data: profiles,
    error: profilesLoadError,
    mutate: mutateProfiles,
  } = useProfiles();
  const [selectedAccountId, setSelectedAccountId] = useAtom(
    selectedAccountIdAtom,
  );
  const [selectedProfileId, setSelectedProfileId] = useAtom(
    selectedProfileIdAtom,
  );
  const selectionLocked = useAtomValue(uploadSelectionLockedAtom);
  const uploadBusyRef = useRef(selectionLocked);
  const creationRequestRef = useRef(0);
  const selectedAccountIdRef = useRef(selectedAccountId);
  const selectedProfileIdRef = useRef(selectedProfileId);
  const selectionGenerationRef = useRef(0);
  const sessionUserIdRef = useRef(sessionUserId);
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isCreatingProfile, setIsCreatingProfile] = useState(false);

  const profileList = profiles ?? [];

  useLayoutEffect(
    () => () => {
      creationRequestRef.current += 1;
    },
    [],
  );

  useLayoutEffect(() => {
    if (sessionUserIdRef.current !== sessionUserId) {
      sessionUserIdRef.current = sessionUserId;
      creationRequestRef.current += 1;
      selectionGenerationRef.current += 1;
      setProfileError(null);
      setIsCreatingProfile(false);
    }
    if (selectedProfileIdRef.current !== selectedProfileId) {
      selectedProfileIdRef.current = selectedProfileId;
      selectionGenerationRef.current += 1;
    }
    if (selectedAccountIdRef.current !== selectedAccountId) {
      creationRequestRef.current += 1;
      selectionGenerationRef.current += 1;
      setProfileError(null);
      setIsCreatingProfile(false);
    }
    selectedAccountIdRef.current = selectedAccountId;
    uploadBusyRef.current = selectionLocked;
  }, [selectedAccountId, selectedProfileId, sessionUserId, selectionLocked]);

  useEffect(() => {
    if (account && !isAdmin) {
      if (adminMode) setAdminMode(false);
      if (selectedAccountId) setSelectedAccountId(null);
      return;
    }
    if (selectedAccountId && accounts) {
      const accountExists = (accounts ?? []).some(
        (account) => account.id === selectedAccountId,
      );
      if (!accountExists) setSelectedAccountId(null);
    }
  }, [
    selectedAccountId,
    accounts,
    setSelectedAccountId,
    isAdmin,
    account,
    adminMode,
    setAdminMode,
  ]);

  const accountList: Account[] = accounts ?? [];
  const selectedAccount = selectedAccountId
    ? accountList.find((account) => account.id === selectedAccountId)
    : null;
  const selectedProfile = profileList.find(
    (profile) => profile.id === selectedProfileId,
  );
  const profileSelectValue = selectedProfile?.id ?? "";

  const handleProfileChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    if (selectionLocked) return;
    const value = event.target.value;
    const nextProfileId = value || null;
    setSelectedProfileId(nextProfileId);
  };

  const handleCreateProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (selectionLocked || isCreatingProfile) return;
    const creationRequest = ++creationRequestRef.current;
    const accountIdAtStart = selectedAccountIdRef.current;
    const selectionGenerationAtStart = selectionGenerationRef.current;
    const sessionUserIdAtStart = sessionUserIdRef.current;
    setProfileError(null);
    setIsCreatingProfile(true);
    try {
      const res = await client.api.v4.users.profiles.$post({
        json: {
          name: newName,
          username: newUsername,
          accountId: selectedAccountIdRef.current ?? undefined,
        },
      });
      if (!res.ok) {
        if (
          sessionUserIdRef.current === sessionUserIdAtStart &&
          selectedAccountIdRef.current === accountIdAtStart &&
          selectionGenerationRef.current === selectionGenerationAtStart
        ) {
          setProfileError(
            "作成できませんでした。ユーザー名の重複がないか確認してください。",
          );
        }
        return;
      }
      const profile = (await res.json()).data;
      if (
        sessionUserIdRef.current !== sessionUserIdAtStart ||
        selectedAccountIdRef.current !== accountIdAtStart ||
        creationRequestRef.current !== creationRequest
      )
        return;
      await mutateProfiles((current) => [...(current ?? []), profile], {
        revalidate: false,
      });
      if (
        sessionUserIdRef.current !== sessionUserIdAtStart ||
        selectedAccountIdRef.current !== accountIdAtStart ||
        creationRequestRef.current !== creationRequest
      )
        return;
      setNewName("");
      setNewUsername("");
      if (
        selectedAccountIdRef.current === accountIdAtStart &&
        selectionGenerationRef.current === selectionGenerationAtStart &&
        !uploadBusyRef.current
      )
        setSelectedProfileId(profile.id);
    } catch {
      if (
        sessionUserIdRef.current === sessionUserIdAtStart &&
        selectedAccountIdRef.current === accountIdAtStart &&
        selectionGenerationRef.current === selectionGenerationAtStart
      )
        setProfileError("プロフィールを作成できませんでした。");
    } finally {
      if (
        sessionUserIdRef.current === sessionUserIdAtStart &&
        selectedAccountIdRef.current === accountIdAtStart &&
        creationRequestRef.current === creationRequest
      )
        setIsCreatingProfile(false);
    }
  };

  return (
    <div className="account-switcher">
      {selectionLocked && (
        <p role="status">
          アップロード処理が完了するまでプロフィールの切替はできません。
        </p>
      )}
      {profilesLoadError && (
        <p role="alert">
          プロフィールを更新できませんでした。{" "}
          <button type="button" onClick={() => void mutateProfiles()}>
            再試行
          </button>
        </p>
      )}
      {profileList.length > 0 && (
        <>
          <label htmlFor="profile-select" className="account-switcher-label">
            プロフィール
          </label>
          <select
            id="profile-select"
            value={profileSelectValue}
            onChange={handleProfileChange}
            disabled={selectionLocked}
            className="account-switcher-select"
          >
            <option value="" disabled>
              プロフィールを選択してください
            </option>
            {profileList.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name} @{profile.username}
                {profile.isDefault ? "（既定）" : ""}
              </option>
            ))}
          </select>
        </>
      )}
      {selectedProfile && (
        <ProfileActions
          key={`actions:${selectedProfile.id}`}
          id={selectedProfile.id}
          username={selectedProfile.username}
          isDefault={selectedProfile.isDefault}
          alternatives={profileList.filter(
            (row) => row.id !== selectedProfile.id,
          )}
          disabled={selectionLocked}
          accountId={selectedAccountId ?? undefined}
          refresh={mutateProfiles}
        />
      )}
      {user && (
        <ProfileVisibilityEditor
          key={`visibility:${user.id}`}
          profile={user}
          selectedProfileId={user.id}
          onSaved={() => void mutateSelf()}
        />
      )}
      <form className="mt-3 flex flex-col gap-2" onSubmit={handleCreateProfile}>
        <input
          className="w-full rounded-md border border-border px-3 py-2"
          aria-label="プロフィール表示名"
          placeholder="表示名"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          maxLength={191}
          required
        />
        <input
          className="w-full rounded-md border border-border px-3 py-2"
          aria-label="プロフィールユーザー名"
          placeholder="ユーザー名（3〜32文字）"
          value={newUsername}
          onChange={(event) => setNewUsername(event.target.value)}
          pattern={"[A-Za-z0-9_\\-]{3,32}"}
          required
        />
        <button
          type="submit"
          className="rounded-md border border-border px-3 py-2 font-medium disabled:opacity-50"
          disabled={isCreatingProfile || selectionLocked}
        >
          {isCreatingProfile ? "作成中..." : "プロフィールを追加"}
        </button>
        {profileError && <p role="alert">{profileError}</p>}
      </form>
      {canAdmin && (
        <label className="mt-3 flex gap-2">
          <input
            type="checkbox"
            checked={adminMode}
            disabled={selectionLocked}
            onChange={(event) => setAdminMode(event.target.checked)}
          />
          管理モード
        </label>
      )}
      {isAdmin && (
        <>
          <label htmlFor="account-select" className="account-switcher-label">
            表示アカウント
          </label>
          <select
            id="account-select"
            value={selectedAccountId || ""}
            disabled={selectionLocked}
            onChange={(event) => {
              if (selectionLocked) return;
              setSelectedAccountId(event.target.value || null);
            }}
            className="account-switcher-select"
          >
            <option value="">{account?.name}（自分）</option>
            {accountList.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          <Link to="/dashboard/admin/accounts" className="mt-3 block underline">
            アカウント管理
          </Link>
          {selectedAccount && (
            <div className="account-switcher-note">
              {selectedAccount.name} を管理中
            </div>
          )}
        </>
      )}
    </div>
  );
};

function ProfileActions({
  id,
  username,
  isDefault,
  alternatives,
  disabled,
  accountId,
  refresh,
}: {
  id: string;
  username: string;
  isDefault: boolean;
  alternatives: { id: string; username: string }[];
  disabled: boolean;
  accountId?: string;
  refresh: () => Promise<unknown>;
}) {
  const [replacementId, setReplacementId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const save = async (remove: boolean) => {
    if (disabled || busy) return;
    setBusy(true);
    setError("");
    try {
      const route = client.api.v4.users.profiles[":id"];
      const res = remove
        ? await route.$delete({
            param: { id },
            query: {
              accountId,
              replacementId: isDefault ? replacementId : undefined,
            },
          })
        : await route.default.$put({ param: { id }, query: { accountId } });
      if (!res.ok) {
        setError(
          remove
            ? "削除できませんでした。投稿や既定の設定を確認してください。"
            : "既定の変更に失敗しました。",
        );
        return;
      }
      await refresh();
    } catch {
      setError("更新結果を確認できませんでした。再読み込みしてください。");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2 my-2 text-sm">
      {!isDefault && (
        <button
          type="button"
          className="underline"
          disabled={disabled || busy}
          onClick={() => void save(false)}
        >
          既定にする
        </button>
      )}
      {alternatives.length > 0 &&
        (confirming ? (
          <>
            <p className="break-all">
              @{username} を削除しますか？ 閲覧権限や招待も削除されます。
            </p>
            {isDefault && (
              <select
                className="account-switcher-select"
                aria-label="次の既定プロフィール"
                value={replacementId}
                onChange={(event) => setReplacementId(event.target.value)}
              >
                <option value="">次の既定を選択</option>
                {alternatives.map((row) => (
                  <option key={row.id} value={row.id}>
                    @{row.username}
                  </option>
                ))}
              </select>
            )}
            <div className="flex justify-between">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  setError("");
                }}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="text-red-600 disabled:opacity-50"
                disabled={disabled || busy || (isDefault && !replacementId)}
                onClick={() => void save(true)}
              >
                削除する
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => setConfirming(true)}
          >
            プロフィールを削除
          </button>
        ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
