import { createHash } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import type { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "@/@types/hono";
import type {
  FormattedMovie,
  PageNavigation,
  PaginatedResponse,
  PaginationMeta,
} from "@/@types/models";
import { filterMovie } from "@/lib/filter";
import { formatMovie } from "@/lib/formatter";
import { prisma } from "@/lib/prisma";
import { getCachedJson, setCachedJson } from "@/lib/redis";
import { movieRoute } from "@/routes/api/v4/movies/[movie]";
import {
  buildMovieListAccessWhere,
  buildProfileAccessFilter,
  canViewOwnedEntity,
  readyOrOwnMovieFilter,
} from "@/utils/buildVisibilityFilter";
import { paginationQuerySchema } from "@/utils/pagination";
import { unauthorized } from "@/utils/response";
import { ok } from "@/utils/response/ok";

const QuerySchema = paginationQuerySchema().extend({
  query: z.string().optional(),
  author: z.string().optional(),
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  includeCount: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value !== "false"),
});

const MOVIE_LIST_CACHE_TTL_SECONDS = 30;
type MoviePageResponse = PaginatedResponse<
  FormattedMovie,
  PageNavigation | PaginationMeta
>;

const app = new Hono<Env>();

export const moviesRoute = app
  .get("/", zValidator("query", QuerySchema), async (c) => {
    const { page, limit, query, author, mine, includeCount } =
      c.req.valid("query");
    const user = c.get("user");

    const cacheKey = !includeCount
      ? `video:movies:list:${createHash("sha256")
          .update(
            JSON.stringify({
              userId: user?.id ?? null,
              role: user?.role ?? null,
              page,
              limit,
              query: query ?? null,
              author: author ?? null,
              mine,
            }),
          )
          .digest("hex")}`
      : null;
    if (cacheKey) {
      const cached = await getCachedJson<MoviePageResponse>(cacheKey);
      if (cached) return ok(c, cached);
    }

    const accessibleAuthorIds =
      user?.role === "ADMIN"
        ? []
        : (
            await prisma.user.findMany({
              where: buildProfileAccessFilter(user),
              select: { id: true },
            })
          ).map((profile) => profile.id);
    const limitedMovieIds =
      user && user.role !== "ADMIN"
        ? (
            await prisma.movieViewer.findMany({
              where: {
                userId: user.id,
                movie: {
                  visibility: "LIMITED",
                  authorId: { in: accessibleAuthorIds },
                },
              },
              select: { movieId: true },
            })
          ).map((viewer) => viewer.movieId)
        : [];
    const authorFilter = mine && user?.role !== "ADMIN" ? undefined : author;

    // Others' movies additionally require a READY variant — in-flight
    // uploads stay private regardless of their stored visibility.
    const conditions: Prisma.MovieWhereInput[] = [
      buildMovieListAccessWhere(user, accessibleAuthorIds, limitedMovieIds),
      readyOrOwnMovieFilter(user),
    ];
    if (query) {
      conditions.push({
        OR: [
          { title: { contains: query } },
          { description: { contains: query } },
        ],
      });
    }
    if (authorFilter) {
      conditions.push({ authorId: authorFilter });
    }
    if (mine) {
      if (!user) unauthorized("Authentication required");
      conditions.push({
        authorId: user.role === "ADMIN" && author ? author : user.id,
      });
    }
    const activeConditions = conditions.filter(
      (condition) => Object.keys(condition).length > 0,
    );
    const where: Prisma.MovieWhereInput =
      activeConditions.length > 0 ? { AND: activeConditions } : {};

    const totalCount = includeCount
      ? await prisma.movie.count({ where })
      : undefined;

    const movies = await prisma.movie.findMany({
      where,
      include: {
        author: {
          include: { profileViewers: { select: { userId: true } } },
        },
        series: {
          include: {
            author: {
              include: { profileViewers: { select: { userId: true } } },
            },
          },
        },
        variants: true,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: includeCount ? limit : limit + 1,
      skip: (page - 1) * limit,
    });

    const hasNext =
      includeCount && totalCount !== undefined
        ? page < Math.ceil(totalCount / limit)
        : movies.length > limit;
    const hasPrev = page > 1;
    const pageMovies = includeCount ? movies : movies.slice(0, limit);

    const pagination: PageNavigation | PaginationMeta =
      includeCount && totalCount !== undefined
        ? {
            page,
            limit,
            totalCount,
            totalPages: Math.ceil(totalCount / limit),
            hasNext,
            hasPrev,
          }
        : {
            page,
            limit,
            hasNext,
            hasPrev,
          };

    const response: MoviePageResponse = {
      items: pageMovies.map((v) =>
        formatMovie(
          filterMovie({
            ...v,
            series:
              v.series && canViewOwnedEntity(v.series, user)
                ? v.series
                : undefined,
          }),
        ),
      ),
      pagination,
    };

    if (cacheKey) {
      await setCachedJson(cacheKey, response, MOVIE_LIST_CACHE_TTL_SECONDS);
    }
    return ok(c, response);
  })
  .route("/", movieRoute);
