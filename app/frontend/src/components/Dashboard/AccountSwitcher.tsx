import { useAtom, useAtomValue } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import {
  selectedAccountIdAtom,
  selectedProfileIdAtom,
  uploadSelectionLockedAtom,
} from "@/atoms/SelectedAccount";
import { ProfileVisibilityEditor } from "@/components/Dashboard/ProfileVisibilityEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAccount } from "@/hooks/useAccount";
import { useProfiles } from "@/hooks/useProfiles";
import { useSelf } from "@/hooks/useUser";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";

export function AccountSwitcher() {
  const { data: account } = useAccount();
  const { data: profiles } = useProfiles();
  const [selectedProfileId, setSelectedProfileId] = useAtom(
    selectedProfileIdAtom,
  );
  const selectionLocked = useAtomValue(uploadSelectionLockedAtom);
  const profileList = profiles ?? [];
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

  return (
    <div className="text-sm wrap-anywhere">
      {selectionLocked && (
        <p role="status" className="mb-2 text-muted-foreground">
          アップロード処理が完了するまでプロフィールの切替はできません。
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
      <div className="mt-4">
        <CreateProfileForm />
      </div>
      {account?.role === "ADMIN" && !selectionLocked && (
        <Button asChild variant="link" className="mt-2">
          <a href="/admin">システム管理</a>
        </Button>
      )}
    </div>
  );
}

export function CreateProfileForm() {
  const { data: authSession } = authClient.useSession();
  const sessionUserId = authSession?.user.id;

  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const [selectedProfileId, setSelectedProfileId] = useAtom(
    selectedProfileIdAtom,
  );
  const selectionLocked = useAtomValue(uploadSelectionLockedAtom);
  const { mutate: mutateProfiles } = useProfiles();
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
    <form className="flex flex-col gap-4" onSubmit={handleCreateProfile}>
      <div className="management-field">
        <label htmlFor="new-profile-name">表示名</label>
        <Input
          id="new-profile-name"
          aria-label="プロフィール表示名"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          maxLength={191}
          required
        />
      </div>
      <div className="management-field">
        <label htmlFor="new-profile-username">ユーザー名</label>
        <Input
          id="new-profile-username"
          aria-label="プロフィールユーザー名"
          aria-describedby="profile-username-hint"
          value={newUsername}
          onChange={(event) => setNewUsername(event.target.value)}
          pattern={"[A-Za-z0-9_\\-]{3,32}"}
          required
        />
        <p id="profile-username-hint" className="text-xs text-muted-foreground">
          半角英数字、ハイフン、アンダースコアで3〜32文字
        </p>
      </div>
      <Button
        type="submit"
        className="self-start"
        disabled={isCreatingProfile || selectionLocked}
      >
        {isCreatingProfile ? "作成中..." : "プロフィールを追加"}
      </Button>
      {profileError && (
        <p role="alert" className="text-destructive">
          {profileError}
        </p>
      )}
    </form>
  );
}

export function ProfileManagement() {
  const { data: user, error, isLoading, mutate: mutateSelf } = useSelf();
  const { data: profileList = [], mutate: mutateProfiles } = useProfiles();
  const selectedProfileId = useAtomValue(selectedProfileIdAtom);
  const selectedAccountId = useAtomValue(selectedAccountIdAtom);
  const selectionLocked = useAtomValue(uploadSelectionLockedAtom);
  const selectedProfile = profileList.find(
    (profile) => profile.id === selectedProfileId,
  );

  return (
    <div className="management-editor space-y-6">
      {selectedProfile && (
        <section className="management-form">
          <div>
            <h2 className="text-lg font-semibold">{selectedProfile.name}</h2>
            <p className="text-muted-foreground">
              @{selectedProfile.username}
              {selectedProfile.isDefault ? " · 既定" : ""}
            </p>
          </div>
          {isLoading && !user && (
            <p role="status" className="text-muted-foreground">
              読み込み中...
            </p>
          )}
          {(error || (!user && !isLoading)) && (
            <div role="alert" className="management-error">
              プロフィールを読み込めませんでした。
              <Button
                variant="outline"
                type="button"
                onClick={() => void mutateSelf()}
              >
                再試行
              </Button>
            </div>
          )}
          {user?.id === selectedProfile.id && (
            <ProfileVisibilityEditor
              key={user.id}
              profile={user}
              selectedProfileId={user.id}
              onSaved={() => {
                void mutateSelf();
                void mutateProfiles();
              }}
            />
          )}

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
        </section>
      )}
      <section className="management-form">
        <h2 className="text-lg font-semibold">新しいプロフィールを作成</h2>
        <CreateProfileForm />
      </section>
    </div>
  );
}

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
  if (isDefault && alternatives.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-sm">
      {!isDefault && (
        <Button
          type="button"
          variant="outline"
          disabled={disabled || busy}
          onClick={() => void save(false)}
        >
          既定にする
        </Button>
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
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  setError("");
                }}
              >
                キャンセル
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={disabled || busy || (isDefault && !replacementId)}
                onClick={() => void save(true)}
              >
                削除する
              </Button>
            </div>
          </>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="text-destructive"
            disabled={disabled || busy}
            onClick={() => setConfirming(true)}
          >
            プロフィールを削除
          </Button>
        ))}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
