import { zValidator } from "@hono/zod-validator";
import type { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { z } from "zod";
import type { Env } from "@/@types/hono";
import { prisma } from "@/lib/prisma";
import {
  MAX_NAME_LENGTH,
  NameSchema,
  UsernameSchema,
} from "@/utils/inputSchemas";
import { paginationQuerySchema } from "@/utils/pagination";
import {
  badRequest,
  forbidden,
  notFound,
  unauthorized,
} from "@/utils/response";
import { ok } from "@/utils/response/ok";

const directoryQuery = paginationQuerySchema(20).extend({
  q: z.string().trim().max(MAX_NAME_LENGTH).optional(),
});
const accountSummary = {
  id: true,
  name: true,
  role: true,
  createdAt: true,
} as const;
const accountDetail = {
  ...accountSummary,
  profiles: {
    where: { kind: "HUMAN" as const },
    select: { id: true, name: true, username: true },
  },
} as const;

const app = new Hono<Env>();
export const accountsRoute = app
  .get("/me", (c) => {
    const account = c.get("account");
    if (!account) unauthorized("Unauthorized");
    return ok(c, account);
  })
  .use("*", async (c, next) => {
    const user = c.get("account");
    if (!user) unauthorized("Unauthorized");
    if (user.role !== "ADMIN") forbidden("Admin access required");
    await next();
  })
  .get("/", zValidator("query", directoryQuery), async (c) => {
    const { q, page, limit } = c.req.valid("query");
    const where: Prisma.AuthUserWhereInput = {};
    if (q) {
      // Prisma uses LIKE for MySQL substring matching. Keep underscores in usernames literal.
      const contains = q.replace(/[\\%_]/g, "\\$&");
      where.OR = [
        { id: { contains } },
        { name: { contains } },
        {
          profiles: {
            some: {
              kind: "HUMAN",
              OR: [{ name: { contains } }, { username: { contains } }],
            },
          },
        },
      ];
    }
    const [totalCount, accounts] = await prisma.$transaction([
      prisma.authUser.count({ where }),
      prisma.authUser.findMany({
        where,
        select: {
          ...accountSummary,
          _count: { select: { profiles: { where: { kind: "HUMAN" } } } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    const items = accounts.map(({ _count, ...account }) => ({
      ...account,
      profileCount: _count.profiles,
    }));
    return ok(c, { items, totalCount, page, limit });
  })
  .get("/:id", async (c) => {
    const account = await prisma.authUser.findUnique({
      where: { id: c.req.param("id") },
      select: accountDetail,
    });
    if (!account) notFound("Account not found");
    return ok(c, account);
  })
  .post(
    "/",
    zValidator(
      "json",
      z.object({ name: NameSchema, username: UsernameSchema }),
    ),
    async (c) => {
      const { name, username } = c.req.valid("json");
      try {
        const account = await prisma.$transaction(async (tx) => {
          const created = await tx.authUser.create({
            data: {
              id: crypto.randomUUID(),
              name,
              profiles: { create: { name, username } },
            },
            select: accountDetail,
          });
          await tx.authUser.update({
            where: { id: created.id },
            data: { defaultProfileId: created.profiles[0].id },
          });
          return created;
        });
        return ok(c, account);
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "P2002"
        )
          badRequest("Username already exists");
        throw error;
      }
    },
  )
  .delete("/:id", async (c) => {
    const id = c.req.param("id");
    if (id === c.get("authUserId"))
      badRequest("Cannot delete your own account");
    try {
      await prisma.$transaction(async (tx) => {
        // Compare the canonical ID: MySQL can match case variants.
        const [account] = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM AuthUser WHERE id = ${id} FOR UPDATE`;
        if (!account) badRequest("Account not found");
        if (account.id === c.get("authUserId"))
          badRequest("Cannot delete your own account");
        // Targets are polymorphic. Inviter and recipient references cascade.
        const profiles = await tx.user.findMany({
          where: { accountId: account.id },
          select: { id: true },
        });
        await tx.accessInvitation.deleteMany({
          where: {
            targetType: "PROFILE",
            targetId: { in: profiles.map((profile) => profile.id) },
          },
        });
        // Owned content restricts deletion; a failed transaction preserves all profiles.
        await tx.user.deleteMany({ where: { accountId: id } });
        await tx.authUser.delete({ where: { id } });
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2003"
      )
        badRequest("Remove owned content before deleting the account");
      throw error;
    }
    return ok(c, { success: true });
  });
