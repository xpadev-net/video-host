import {
  createFileRoute,
  Link,
  useBlocker,
  useNavigate,
} from "@tanstack/react-router";
import type { FormattedMovie, Visibility } from "@video-host/backend";
import { useSetAtom } from "jotai";
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { uploadSelectionLockedAtom } from "@/atoms/SelectedAccount";
import { useManagementLinks } from "@/components/Admin/ManagedLink";
import { DashboardLoading } from "@/components/Dashboard/DashboardLoading";
import { ViewerManager } from "@/components/Dashboard/ViewerManager";
import { useConfirm } from "@/components/Feedback/FeedbackProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader, PageState } from "@/components/ui/page";
import { ApiEndpoint } from "@/contexts/env";
import { useProfileSelectionGeneration } from "@/hooks/useProfileSelectionGeneration";
import { useUpload } from "@/hooks/useUpload";
import { authClient } from "@/lib/auth-client";
import { client } from "@/lib/client";

export const Route = createFileRoute("/_app/dashboard/videos/$id/edit")({
  head: () => ({ meta: [{ title: "動画を編集" }] }),
  component: EditVideoPage,
});

interface EncodeProgress {
  status: "queued" | "processing" | "retrying" | "completed" | "failed";
  progress?: number;
  queuePosition?: number;
  currentTime?: number;
  duration?: number;
}

const isEncodeProgress = (value: unknown): value is EncodeProgress => {
  if (typeof value !== "object" || value === null || !("status" in value)) {
    return false;
  }
  return ["queued", "processing", "retrying", "completed", "failed"].includes(
    String(value.status),
  );
};

function EditVideoPage() {
  const { id } = Route.useParams();
  return <EditVideoPageContent id={id} />;
}

export function EditVideoPageContent({ id }: { id: string }) {
  const links = useManagementLinks("videos");
  const navigate = useNavigate();
  const confirm = useConfirm();
  const { data: authSession, isPending: sessionPending } =
    authClient.useSession();
  const session = authSession?.user.id;

  const [movie, setMovie] = useState<FormattedMovie | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("PUBLIC");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [encodeProgress, setEncodeProgress] = useState<EncodeProgress | null>(
    null,
  );
  const { resume, state: uploadState } = useUpload();
  const resumeFileInputRef = useRef<HTMLInputElement>(null);
  const resumeActiveRef = useRef(false);
  const fetchGenerationRef = useRef(0);
  const isResuming =
    uploadState.phase === "uploading" ||
    uploadState.phase === "completing" ||
    uploadState.phase === "creating";
  const hasMovie = movie !== null;
  const movieVariantStatus = movie?.variants?.[0]?.status;
  const {
    selectedAccountId,
    selectedProfileId,
    generationRef: selectionGenerationRef,
  } = useProfileSelectionGeneration(() => {
    fetchGenerationRef.current += 1;
    setMovie(null);
    setIsLoading(true);
    setIsSubmitting(false);
    setError(null);
  });

  const setSelectionLocked = useSetAtom(uploadSelectionLockedAtom);
  useLayoutEffect(() => {
    if (!selectedAccountId || !isResuming) return;
    setSelectionLocked(true);
    return () => setSelectionLocked(false);
  }, [isResuming, selectedAccountId, setSelectionLocked]);

  useBlocker({
    shouldBlockFn: async () =>
      !(await confirm({
        title: "アップロード中です",
        description: "ファイルの再アップロードが完了するまで移動できません。",
        confirmLabel: "ページを離れる",
        destructive: true,
      })),
    enableBeforeUnload: isResuming,
    disabled: !isResuming,
  });

  const fetchMovie = useCallback(
    async (options?: { preserveForm?: boolean }) => {
      const generation = ++fetchGenerationRef.current;
      if (sessionPending) return;
      if (!session) {
        setLoadError("ログイン状態を確認できませんでした");
        setIsLoading(false);
        return;
      }

      try {
        const res = await client.api.v4.movies[":movie"].$get(
          { param: { movie: id } },
          { headers: { "X-Profile-Id": selectedProfileId ?? "" } },
        );

        if (Number(res.status) === 404) {
          if (generation === fetchGenerationRef.current)
            setLoadError("動画が見つかりません");
          return;
        }
        if (!res.ok) {
          throw new Error("Failed to fetch");
        }

        const json = await res.json();
        if (generation !== fetchGenerationRef.current) return;
        const movieData = json.data;
        if (selectedAccountId && movieData.author.id !== selectedProfileId) {
          setLoadError("このプロフィールの動画ではありません");
          return;
        }
        setMovie(movieData);
        if (!options?.preserveForm) {
          setTitle(movieData.title);
          setDescription(movieData.description || "");
          setVisibility(movieData.visibility);
        }
      } catch {
        if (generation === fetchGenerationRef.current)
          setLoadError("動画の取得に失敗しました");
      } finally {
        if (generation === fetchGenerationRef.current) setIsLoading(false);
      }
    },
    [id, session, sessionPending, selectedProfileId, selectedAccountId],
  );

  useEffect(() => {
    void fetchMovie();
    return () => {
      fetchGenerationRef.current += 1;
    };
  }, [fetchMovie]);

  const handleResumeFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const selectedFile = e.target.files?.[0];
    input.value = "";
    if (!selectedFile || typeof id !== "string" || resumeActiveRef.current) {
      return;
    }
    resumeActiveRef.current = true;
    try {
      const succeeded = await resume(id, selectedFile);
      if (succeeded) {
        // Refresh variant status without overwriting edits made during resume.
        await fetchMovie({ preserveForm: true });
      }
    } finally {
      resumeActiveRef.current = false;
    }
  };

  // SSE for encoding progress with authentication
  useEffect(() => {
    if (!hasMovie || !session || movieVariantStatus !== "PROCESSING") {
      return;
    }

    // Use dynamic import to avoid SSR issues
    const controller = new AbortController();
    let disposed = false;

    const setupSSE = async () => {
      const { EventSourcePlus } = await import("event-source-plus");
      if (controller.signal.aborted) return;

      const profileId = selectedProfileId;
      const url = new URL(
        `${ApiEndpoint}/api/v4/progress/${encodeURIComponent(id)}`,
        window.location.origin,
      ).href;

      const eventSource = new EventSourcePlus(url, {
        credentials: "include",
        headers: {
          ...(profileId ? { "X-Profile-Id": profileId } : {}),
          ...(selectedAccountId
            ? { "X-Account-Id": selectedAccountId, "X-Admin-Mode": "true" }
            : {}),
        },
        signal: controller.signal,
      });

      // EventSourcePlus overrides options.signal with its own controller, so
      // cancelling (and stopping its automatic reconnects) has to go through
      // the controller returned by listen().
      const stream = eventSource.listen({
        onMessage: (event) => {
          // The server closes the stream with "end" when there is nothing
          // to report; abort so the client does not reconnect forever.
          if (event.event === "end") {
            controller?.abort();
            return;
          }
          try {
            const parsed: unknown = JSON.parse(event.data);
            if (!isEncodeProgress(parsed)) return;
            const data = parsed;
            setEncodeProgress(data);

            // Reload movie data when completed
            if (data.status === "completed" || data.status === "failed") {
              controller?.abort();
              // Refresh movie data
              client.api.v4.movies[":movie"]
                .$get(
                  { param: { movie: id } },
                  { headers: { "X-Profile-Id": profileId ?? "" } },
                )
                .then(async (res) => {
                  if (!disposed && res.ok) {
                    const json = await res.json();
                    setMovie(json.data);
                    setEncodeProgress(null);
                  }
                })
                .catch(() => {
                  if (!disposed)
                    setError("動画の更新状況を取得できませんでした");
                });
            }
          } catch (_e) {
            // ignore parse errors
          }
        },
        onResponseError: () => {
          controller?.abort();
        },
      });
      if (controller.signal.aborted) {
        stream.abort();
      } else {
        controller.signal.addEventListener("abort", () => stream.abort(), {
          once: true,
        });
      }
    };

    void setupSSE().catch(() => {
      if (!controller.signal.aborted) {
        setError("エンコード状況の取得に失敗しました");
      }
    });

    return () => {
      disposed = true;
      controller.abort();
    };
  }, [
    hasMovie,
    id,
    movieVariantStatus,
    selectedProfileId,
    selectedAccountId,
    session,
  ]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isResuming) return;

    setIsSubmitting(true);
    setError(null);
    const selectionGeneration = selectionGenerationRef.current;

    try {
      const res = await client.api.v4.movies[":movie"].$patch(
        {
          param: { movie: id },
          json: {
            title: title.trim(),
            description: description.trim(),
            visibility,
          },
        },
        { headers: { "X-Profile-Id": selectedProfileId ?? "" } },
      );

      if (!res.ok) {
        throw new Error("Failed to update");
      }

      if (selectionGenerationRef.current === selectionGeneration)
        await navigate(links.list);
    } catch (err) {
      if (selectionGenerationRef.current === selectionGeneration) {
        setError(err instanceof Error ? err.message : "更新に失敗しました");
        setIsSubmitting(false);
      }
    }
  };

  if (isLoading) {
    return <DashboardLoading />;
  }

  if (!movie) {
    return (
      <PageState
        alert
        title={loadError ?? "動画が見つかりません"}
        action={
          <Button asChild variant="outline">
            <Link {...links.list}>動画一覧へ戻る</Link>
          </Button>
        }
      />
    );
  }

  const variant = movie.variants?.[0];
  const isEncoding = variant?.status === "PROCESSING";
  const isUploadPending = variant?.status === "UPLOADING";
  return (
    <div className="management-editor">
      <PageHeader title="動画を編集" />

      {/* Encoding Progress Display */}
      {isEncoding && (
        <div
          className="mb-6 space-y-3 rounded-lg border bg-muted/50 p-4 text-sm"
          aria-live="polite"
        >
          <div className="font-medium">
            <span>
              {encodeProgress?.status === "queued" && (
                <>
                  エンコード待ち
                  {encodeProgress.queuePosition &&
                    encodeProgress.queuePosition > 0 &&
                    ` (待ち順: ${encodeProgress.queuePosition}番目)`}
                </>
              )}
              {encodeProgress?.status === "processing" && (
                <>エンコード中 ({encodeProgress.progress ?? 0}%)</>
              )}
              {encodeProgress?.status === "retrying" && (
                <>リトライ中... しばらくお待ちください</>
              )}
              {!encodeProgress && "エンコード中..."}
            </span>
          </div>
          {encodeProgress?.status === "processing" && (
            <div className="h-2 overflow-hidden rounded bg-muted">
              <div
                className="h-full rounded bg-primary transition-[width]"
                style={{ width: `${encodeProgress.progress ?? 0}%` }}
              />
            </div>
          )}
          {encodeProgress?.currentTime !== undefined &&
            encodeProgress?.duration !== undefined && (
              <div className="text-muted-foreground tabular-nums">
                {encodeProgress.currentTime}秒 / {encodeProgress.duration}秒
              </div>
            )}
        </div>
      )}

      {/* Upload resume: record exists but the file never fully landed */}
      {isUploadPending && (
        <div
          className="mb-6 flex flex-col gap-3 rounded-lg border bg-muted/50 p-4 text-sm"
          aria-live="polite"
        >
          {isResuming ? (
            <>
              <div className="font-medium">
                アップロード中 ({uploadState.progress}%)
              </div>
              <div className="h-2 overflow-hidden rounded bg-muted">
                <div
                  className="h-full rounded bg-primary transition-[width]"
                  style={{ width: `${uploadState.progress}%` }}
                />
              </div>
            </>
          ) : (
            <>
              <span>
                この動画はアップロードが完了していません。ファイルを選択するとアップロードを再開できます。
              </span>
              <Button
                type="button"
                className="self-start"
                onClick={() => resumeFileInputRef.current?.click()}
                disabled={isResuming || resumeActiveRef.current}
              >
                アップロードを再開
              </Button>
            </>
          )}
          {uploadState.phase === "error" && (
            <div className="management-error" role="alert">
              {uploadState.error}
            </div>
          )}
        </div>
      )}
      <input
        ref={resumeFileInputRef}
        type="file"
        accept="video/*"
        onChange={(e) => void handleResumeFileChange(e)}
        disabled={isResuming}
        hidden
      />

      {variant?.status === "FAILED" && (
        <div className="management-error mb-6" role="alert">
          エンコードに失敗しました。動画を削除して再度アップロードしてください。
        </div>
      )}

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
            onChange={(e) => setVisibility(e.target.value as Visibility)}
          >
            <option value="PUBLIC">公開</option>
            <option value="UNLISTED">限定公開</option>
            <option value="LIMITED">指定ユーザー公開</option>
            <option value="PRIVATE">非公開</option>
          </select>
        </div>

        {visibility === "LIMITED" && (
          <div className="management-field">
            <span className="text-sm font-medium">公開するユーザー</span>
            <ViewerManager
              targetType="MOVIE"
              targetId={movie.id}
              viewers={movie.viewers ?? []}
            />
          </div>
        )}

        {error && (
          <div className="management-error" role="alert">
            {error}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => void navigate(links.list)}
            variant="outline"
          >
            キャンセル
          </Button>
          <Button
            type="submit"
            disabled={!title.trim() || isSubmitting || isResuming}
            className="self-start"
          >
            {isSubmitting ? "保存中..." : "保存"}
          </Button>
        </div>
      </form>
    </div>
  );
}
