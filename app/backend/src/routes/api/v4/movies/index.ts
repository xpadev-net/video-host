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

    let accessibleAuthorIds: string[] = [];
    let limitedMovieIds: string[] = [];
    let hasOwnedMovies = false;
    if (user?.role !== "ADMIN") {
      const [profiles, viewers, ownMovie] = await Promise.all([
        prisma.user.findMany({
          where: buildProfileAccessFilter(user),
          select: { id: true },
        }),
        user
          ? prisma.movieViewer.findMany({
              where: { userId: user.id },
              select: {
                movieId: true,
                movie: {
                  select: { visibility: true, authorId: true },
                },
              },
            })
          : Promise.resolve([]),
        user
          ? prisma.movie.findFirst({
              where: { authorId: user.id },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);
      accessibleAuthorIds = profiles.map((profile) => profile.id);
      const accessible = new Set(accessibleAuthorIds);
      limitedMovieIds = viewers
        .filter(
          (viewer) =>
            viewer.movie.visibility === "LIMITED" &&
            accessible.has(viewer.movie.authorId),
        )
        .map((viewer) => viewer.movieId);
      hasOwnedMovies = Boolean(ownMovie);
    }
    const authorFilter = mine && user?.role !== "ADMIN" ? undefined : author;

    // Others' movies additionally require a READY variant — in-flight
    // uploads stay private regardless of their stored visibility.
    const conditions: Prisma.MovieWhereInput[] = [
      buildMovieListAccessWhere(
        user,
        accessibleAuthorIds,
        limitedMovieIds,
        hasOwnedMovies,
      ),
      readyOrOwnMovieFilter(user, hasOwnedMovies),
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

    return ok(c, response);
  })
  .route("/", movieRoute);
