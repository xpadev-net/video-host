import type { FilteredUser, Visibility } from "@video-host/backend";
import { useState } from "react";
import { ViewerManager } from "@/components/Dashboard/ViewerManager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { client } from "@/lib/client";

type Props = {
  profile: FilteredUser;
  selectedProfileId: string;
  onSaved: () => void;
};

export const ProfileVisibilityEditor: React.FC<Props> = ({
  profile,
  selectedProfileId,
  onSaved,
}) => {
  const [name, setName] = useState(profile.name);
  const [saved, setSaved] = useState(false);
  const nameChanged = name.trim() !== profile.name;
  const [visibility, setVisibility] = useState<Visibility>(
    profile.visibility ?? "PUBLIC",
  );
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isShareable = visibility === "LIMITED" || visibility === "PRIVATE";

  const handleSave = async () => {
    if (isSaving || !name.trim()) return;
    setIsSaving(true);
    setSaved(false);
    setError(null);
    try {
      const res = await client.api.v4.users.me.$patch(
        { json: { visibility, ...(nameChanged ? { name: name.trim() } : {}) } },
        { headers: { "X-Profile-Id": selectedProfileId } },
      );
      if (!res.ok) throw new Error("Failed to save");
      setSaved(true);
      setName(name.trim());
      onSaved();
    } catch {
      setError("プロフィールを保存できませんでした");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSave();
        }}
      >
        <div className="management-field">
          <label htmlFor="profile-name">表示名</label>
          <Input
            id="profile-name"
            required
            maxLength={191}
            disabled={isSaving}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSaved(false);
            }}
          />
        </div>
        <div className="management-field">
          <label htmlFor="profile-visibility">プロフィール公開設定</label>
          <select
            id="profile-visibility"
            value={visibility}
            disabled={isSaving}
            onChange={(event) => {
              setVisibility(event.target.value as Visibility);
              setSaved(false);
            }}
          >
            <option value="PUBLIC">公開</option>
            <option value="UNLISTED">限定公開</option>
            <option value="LIMITED">指定ユーザー公開</option>
            <option value="PRIVATE">非公開</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={isSaving || !name.trim()}>
            {isSaving ? "保存中..." : "プロフィールを保存"}
          </Button>
          {saved && (
            <span role="status" className="text-muted-foreground">
              保存しました
            </span>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      {isShareable && (
        <ViewerManager
          targetType="PROFILE"
          targetId={profile.id}
          viewers={profile.viewers ?? []}
        />
      )}
    </>
  );
};
