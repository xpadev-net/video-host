import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useRef, useState } from "react";
import { useManagementLinks } from "@/components/Admin/ManagedLink";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, PageState } from "@/components/ui/page";
import { useProfileSelectionGeneration } from "@/hooks/useProfileSelectionGeneration";
import { useSelf } from "@/hooks/useUser";
import { client } from "@/lib/client";

export const Route = createFileRoute("/_app/dashboard/playlists/new")({
  head: () => ({ meta: [{ title: "プレイリストを作成" }] }),
  component: NewPlaylistPage,
});

export function NewPlaylistPage() {
  const links = useManagementLinks("playlists");
  const navigate = useNavigate();
  const { data: user, isLoading } = useSelf();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<
    "PUBLIC" | "UNLISTED" | "PRIVATE"
  >("PUBLIC");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submissionIdRef = useRef(0);
  const { selectedProfileId, generationRef: selectionGenerationRef } =
    useProfileSelectionGeneration(() => {
      setTitle("");
      setDescription("");
      setVisibility("PUBLIC");
      setError(null);
      setIsSubmitting(false);
    });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setIsSubmitting(true);
    setError(null);
    const selectionGeneration = selectionGenerationRef.current;
    const submissionId = ++submissionIdRef.current;

    try {
      const res = await client.api.v4.playlists.$post(
        {
          json: {
            title: title.trim(),
            description: description.trim(),
            visibility,
            asUserId: undefined,
          },
        },
        {
          headers: { "X-Profile-Id": selectedProfileId ?? "" },
        },
      );

      if (!res.ok) {
        throw new Error("作成に失敗しました");
      }

      if (selectionGenerationRef.current === selectionGeneration)
        await navigate(links.list);
    } catch (err) {
      if (selectionGenerationRef.current === selectionGeneration)
        setError(err instanceof Error ? err.message : "作成に失敗しました");
    } finally {
      if (submissionIdRef.current === submissionId) setIsSubmitting(false);
    }
  };

  if (isLoading) return <DashboardLoading />;
  if (!user) return <PageState title="ログインしてください" />;

  return (
    <div className="management-editor">
      <PageHeader title="プレイリストを作成" />
      <form onSubmit={handleSubmit} className="management-form">
        <div className="management-field">
          <label htmlFor="title">タイトル</label>
          <Input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>
        <div className="management-field">
          <label htmlFor="description">説明</label>
          <textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
          />
        </div>
        <div className="management-field">
          <label htmlFor="visibility">公開設定</label>
          <select
            id="visibility"
            value={visibility}
            onChange={(e) =>
              setVisibility(e.target.value as "PUBLIC" | "UNLISTED" | "PRIVATE")
            }
          >
            <option value="PUBLIC">公開</option>
            <option value="UNLISTED">限定公開</option>
            <option value="PRIVATE">非公開</option>
          </select>
        </div>
        {error && (
          <div className="management-error" role="alert">
            {error}
          </div>
        )}
        <Button
          type="submit"
          disabled={!title.trim() || isSubmitting}
          className="self-start"
        >
          {isSubmitting ? "作成中..." : "作成"}
        </Button>
      </form>
    </div>
  );
}
