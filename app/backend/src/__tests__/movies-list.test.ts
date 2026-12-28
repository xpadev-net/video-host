import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../@types/hono";

const database = vi.hoisted(() => ({
  movie: { count: vi.fn(), findMany: vi.fn() },
  movieViewer: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: database }));
vi.mock("@/lib/redis", () => ({
  addEncodeJob: vi.fn(),
  setEncodeProgress: vi.fn(),
  getCachedJson: vi.fn().mockResolvedValue(null),
  setCachedJson: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/lib/s3", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/s3")>()),
  deleteProdFile: vi.fn(),
  deleteTmpFile: vi.fn(),
  getTmpFileSize: vi.fn(),
}));

import { getCachedJson } from "@/lib/redis";
import { moviesRoute } from "../routes/api/v4/movies";

const app = new Hono<Env>();
app.route("/movies", moviesRoute);

const movie = (id: string) => ({
  id,
  title: id,
  description: null,
  duration: 60,
  variants: [],
  thumbnailUrl: null,
  visibility: "PUBLIC",
  author: {
    id: "alice",
    name: "Alice",
    username: "alice",
    avatarUrl: null,
  },
  series: null,
  viewers: [],
  createdAt: new Date("2026-01-02T03:04:05.000Z"),
});

beforeEach(() => {
  vi.clearAllMocks();
  database.user.findMany.mockResolvedValue([{ id: "alice" }]);
  database.movieViewer.findMany.mockResolvedValue([]);
  vi.mocked(getCachedJson).mockResolvedValue(null);
});

describe("movie list pagination", () => {
  it("returns exact pagination by default", async () => {
    database.movie.count.mockResolvedValue(3);
    database.movie.findMany.mockResolvedValue([movie("m1")]);

    const res = await app.request("/movies?limit=1");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(database.user.findMany).toHaveBeenCalledWith({
      where: { visibility: "PUBLIC" },
      select: { id: true },
    });
    expect(database.movie.count).toHaveBeenCalledTimes(1);
    expect(database.movie.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 1, skip: 0 }),
    );
    expect(body.data.pagination).toEqual({
      page: 1,
      limit: 1,
      totalCount: 3,
      totalPages: 3,
      hasNext: true,
      hasPrev: false,
    });
  });

  it("skips the count query and detects the next page with one extra row", async () => {
    database.movie.findMany.mockResolvedValue([movie("m1"), movie("m2")]);

    const res = await app.request("/movies?limit=1&includeCount=false");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(database.movie.count).not.toHaveBeenCalled();
    expect(database.movie.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 2, skip: 0 }),
    );
    expect(body.data.items).toHaveLength(1);
    expect(body.data.pagination).toEqual({
      page: 1,
      limit: 1,
      hasNext: true,
      hasPrev: false,
    });
  });

  it("serves non-counted lists from the shared cache when present", async () => {
    const cached = {
      items: [],
      pagination: {
        page: 1,
        limit: 30,
        hasNext: false,
        hasPrev: false,
      },
    };
    vi.mocked(getCachedJson).mockResolvedValueOnce(cached);

    const res = await app.request("/movies?limit=30&includeCount=false");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual(cached);
    expect(database.user.findMany).not.toHaveBeenCalled();
    expect(database.movie.findMany).not.toHaveBeenCalled();
  });

  it("reports no next page when the extra row is absent", async () => {
    database.movie.findMany.mockResolvedValue([movie("m2")]);

    const res = await app.request("/movies?page=2&limit=1&includeCount=false");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(database.movie.count).not.toHaveBeenCalled();
    expect(database.movie.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 2, skip: 1 }),
    );
    expect(body.data.items).toHaveLength(1);
    expect(body.data.pagination).toEqual({
      page: 2,
      limit: 1,
      hasNext: false,
      hasPrev: true,
    });
  });
});
