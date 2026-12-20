import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/@types/account";
import type { Env } from "../@types/hono";

const database = vi.hoisted(() => ({
  movie: { create: vi.fn(), findUnique: vi.fn() },
  movieVariant: {
    updateMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
  },
  series: { findUnique: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
}));
const s3 = vi.hoisted(() => ({
  getTmpFileSize: vi.fn(),
  deleteTmpFile: vi.fn().mockResolvedValue(undefined),
  getPresignedUploadUrl: vi.fn().mockResolvedValue("https://s3.test/put"),
}));
const queue = vi.hoisted(() => ({
  enqueueBotUpload: vi.fn(),
  addEncodeJob: vi.fn(),
  setEncodeProgress: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: database }));
vi.mock("@/lib/redis", () => ({
  ...queue,
}));
vi.mock("@/lib/s3", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/s3")>()),
  ...s3,
  deleteProdFile: vi.fn(),
}));

import { generateUploadKey } from "../lib/s3";
import { moviesRoute } from "../routes/api/v4/movies";
import { uploadRoute } from "../routes/api/v4/upload";

const alice: User = {
  kind: "HUMAN",
  id: "alice",
  name: "alice",
  username: "alice",
  role: "USER",

  accountId: "auth-alice",
  avatarUrl: null,
  visibility: "PUBLIC",
  externalId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const app = new Hono<Env>();
app.use("*", async (c, next) => {
  c.set("user", alice);
  await next();
});
app.route("/movies", moviesRoute);
app.route("/upload", uploadRoute);

const post = (path: string, body: unknown) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  vi.clearAllMocks();
  s3.getTmpFileSize.mockResolvedValue(1024);
  database.movieVariant.findFirst.mockResolvedValue(null);
});

describe("generateUploadKey", () => {
  it("is unique per call and keeps only a sanitized extension", () => {
    const a = generateUploadKey("u1", "日本語.MP4");
    const b = generateUploadKey("u1", "日本語.MP4");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^uploads\/u1\/[0-9a-f-]{36}\.mp4$/);
  });

  it("stays within the DB column for very long filenames", () => {
    expect(generateUploadKey("u1", `${"a".repeat(2000)}.mp4`).length).toBe(
      "uploads/u1/".length + 36 + 4,
    );
  });
});

describe("upload validation", () => {
  it("requires the file size so the presigned URL can be bound to it", async () => {
    const res = await post("/upload/init", {
      filename: "a.mp4",
      contentType: "video/mp4",
    });
    expect(res.status).toBe(400);
  });

  it("rejects sizes above the limit", async () => {
    const res = await post("/upload/init", {
      filename: "a.mp4",
      contentType: "video/mp4",
      size: Number.MAX_SAFE_INTEGER,
    });
    expect(res.status).toBe(400);
  });

  it("no longer accepts client-chosen s3Keys via POST /movies", async () => {
    const res = await post("/movies", {
      title: "t",
      s3Key: "uploads/bob/abc.mp4",
    });
    expect(res.status).toBe(404);
    expect(database.movie.create).not.toHaveBeenCalled();
  });

  it("accepts an empty-type fallback but not other types", async () => {
    const ok = await post("/upload/init", {
      filename: "a.mkv",
      contentType: "application/octet-stream",
      size: 10,
    });
    expect(ok.status).not.toBe(400);
  });

  it("no longer exposes the legacy presigned-url endpoint", async () => {
    const res = await post("/upload/presigned-url", {
      filename: "a.mp4",
      contentType: "video/mp4",
    });
    expect(res.status).toBe(404);
  });

  it("rejects non-video content types", async () => {
    const res = await post("/upload/init", {
      filename: "a.html",
      contentType: "text/html",
      size: 10,
    });
    expect(res.status).toBe(400);
  });

  it("rejects overly long filenames", async () => {
    const res = await post("/upload/init", {
      filename: `${"a".repeat(300)}.mp4`,
      contentType: "video/mp4",
    });
    expect(res.status).toBe(400);
  });

  it("rejects and removes oversized uploads on complete", async () => {
    database.movie.findUnique.mockResolvedValue({
      id: "m1",
      authorId: "alice",
      variants: [
        { id: "v1", status: "UPLOADING", s3Key: "uploads/alice/x.mp4" },
      ],
    });
    s3.getTmpFileSize.mockResolvedValue(Number.MAX_SAFE_INTEGER);
    const res = await post("/upload/m1/complete", {});
    expect(res.status).toBe(400);
    expect(s3.deleteTmpFile).toHaveBeenCalledWith("uploads/alice/x.mp4");
    expect(database.movieVariant.updateMany).not.toHaveBeenCalled();
  });

  it("completes init → URL → complete once and makes duplicate complete idempotent", async () => {
    database.movieVariant.updateMany.mockResolvedValue({ count: 1 });
    const author = alice;
    database.movie.create.mockImplementation(
      async ({
        data,
      }: {
        data: { variants: { create: { s3Key: string } } };
      }) => ({
        id: "m1",
        title: "a",
        description: null,
        duration: 0,
        thumbnailUrl: null,
        visibility: "PRIVATE",
        createdAt: new Date(),
        author,
        variants: [
          {
            id: "v1",
            variantId: "original",
            contentUrl: "",
            s3Key: data.variants.create.s3Key,
            status: "UPLOADING",
          },
        ],
      }),
    );

    const initialized = await post("/upload/init", {
      filename: "a.mp4",
      contentType: "video/mp4",
      size: 1024,
    });
    expect(initialized.status).toBe(200);
    const {
      data: { key: initialKey },
    } = (await initialized.json()) as { data: { key: string } };

    database.movie.findUnique.mockResolvedValueOnce({
      id: "m1",
      authorId: alice.id,
      variants: [{ id: "v1", status: "UPLOADING", s3Key: initialKey }],
    });
    const refreshed = await post("/upload/m1/url", {
      filename: "a.mp4",
      contentType: "video/mp4",
      size: 1024,
    });
    expect(refreshed.status).toBe(200);
    const {
      data: { key },
    } = (await refreshed.json()) as { data: { key: string } };

    database.movie.findUnique.mockResolvedValueOnce({
      id: "m1",
      authorId: alice.id,
      variants: [{ id: "v1", status: "UPLOADING", s3Key: key }],
    });
    const completed = await post("/upload/m1/complete", {});
    expect(completed.status).toBe(200);
    expect(database.movieVariant.updateMany).toHaveBeenCalledWith({
      where: { id: "v1", status: "UPLOADING", s3Key: key },
      data: { status: "PROCESSING" },
    });

    database.movie.findUnique.mockResolvedValueOnce({
      id: "m1",
      authorId: alice.id,
      variants: [{ id: "v1", status: "PROCESSING", s3Key: key }],
    });
    const duplicate = await post("/upload/m1/complete", {});
    expect(duplicate.status).toBe(200);
    expect(queue.addEncodeJob).toHaveBeenCalledTimes(1);
  });
});

describe("bot upload attempts", () => {
  const attempt = "uploads/bot/one.mp4";
  const variant = {
    id: "v",
    s3Key: attempt,
    status: "UPLOADING",
    updatedAt: new Date(),
  };
  const movie = {
    id: "movie",
    authorId: "bot",
    author: { kind: "BOT" },
    variants: [variant],
  };
  function upload(admin = false) {
    const api = new Hono<Env>();
    api.use("*", async (c, next) => {
      c.set(
        "user",
        admin
          ? { ...alice, role: "ADMIN" }
          : { ...alice, kind: "BOT", accountId: null, id: "bot" },
      );
      if (!admin) c.set("botExpiresAt", Date.now() + 60000);
      await next();
    });
    api.route("/upload", uploadRoute);
    return api;
  }
  const complete = (key: string) =>
    upload().request("/upload/movie/complete", {
      method: "POST",
      headers: { "X-Upload-Key": key },
    });
  it("requires the exact active key before checking storage or queueing", async () => {
    database.movie.findUnique.mockResolvedValue(movie);
    for (const key of ["", "uploads/bot/old.mp4"])
      expect((await complete(key)).status).toBe(400);
    expect(s3.getTmpFileSize).not.toHaveBeenCalled();
    database.movieVariant.updateMany.mockResolvedValue({ count: 0 });
    database.movieVariant.findUnique.mockResolvedValue({
      ...variant,
      s3Key: "other",
      status: "PROCESSING",
    });
    expect((await complete(attempt)).status).toBe(400);
    expect(queue.enqueueBotUpload).not.toHaveBeenCalled();
  });
  it("cannot delegate bot completion or URL issuance to a browser admin", async () => {
    database.movie.findUnique.mockResolvedValue(movie);
    for (const path of ["url", "complete"])
      expect(
        (
          await upload(true).request(`/upload/movie/${path}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              filename: "a.mp4",
              contentType: "video/mp4",
              size: 1,
            }),
          })
        ).status,
      ).toBe(403);
  });
  it("keeps PROCESSING on a lost acknowledgement and retries the same job", async () => {
    database.movie.findUnique.mockResolvedValue(movie);
    database.movieVariant.updateMany.mockResolvedValue({ count: 1 });
    const current = { ...variant, status: "PROCESSING" };
    database.movieVariant.findUnique.mockResolvedValue(current);
    queue.enqueueBotUpload.mockRejectedValueOnce(new Error("Lost reply"));
    expect((await complete(attempt)).status).toBe(500);
    database.movie.findUnique.mockResolvedValue({
      ...movie,
      variants: [current],
    });
    expect((await complete(attempt)).status).toBe(200);
    expect(database.movieVariant.updateMany).toHaveBeenCalledTimes(1);
    expect(queue.enqueueBotUpload).toHaveBeenCalledTimes(2);
    expect(queue.enqueueBotUpload.mock.calls[0]).toEqual(
      queue.enqueueBotUpload.mock.calls[1],
    );
    expect(queue.setEncodeProgress).not.toHaveBeenCalled();
    database.movie.findUnique.mockResolvedValue({
      ...movie,
      variants: [{ ...current, updatedAt: new Date(0) }],
    });
    expect((await complete(attempt)).status).toBe(400);
    expect(queue.enqueueBotUpload).toHaveBeenCalledTimes(2);
  });
  it("preserves the existing attempt and avoids orphan movies when signing fails", async () => {
    database.movie.findUnique.mockResolvedValue(movie);
    for (const path of ["init", "movie/url"]) {
      s3.getPresignedUploadUrl.mockRejectedValueOnce(
        new Error("Credential expired"),
      );
      const response = await upload().request(`/upload/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          filename: "a.mp4",
          contentType: "video/mp4",
          size: 1,
        }),
      });
      expect(response.status).toBe(500);
    }
    expect(database.movie.create).not.toHaveBeenCalled();
    expect(database.movieVariant.updateMany).not.toHaveBeenCalled();
    expect(s3.deleteTmpFile).not.toHaveBeenCalled();
  });
  it("signs conditional PUTs only for bots and bounds their lifetime", async () => {
    const { getPresignedUploadUrl } =
      await vi.importActual<typeof import("../lib/s3")>("../lib/s3");
    const sign = async (expiry?: number) =>
      new URL(await getPresignedUploadUrl(attempt, "video/mp4", 1024, expiry))
        .searchParams;
    const params = await sign(Date.now() + 60000);
    expect(params.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
      expect.arrayContaining(["content-length", "if-none-match"]),
    );
    expect(Number(params.get("X-Amz-Expires"))).toBeLessThanOrEqual(60);
    expect((await sign(Date.now() + 3600000)).get("X-Amz-Expires")).toBe("300");
    expect((await sign()).get("X-Amz-SignedHeaders")).not.toContain(
      "if-none-match",
    );
    await expect(sign(0)).rejects.toMatchObject({ status: 401 });
  });
});
