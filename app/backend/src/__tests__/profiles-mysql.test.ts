import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import type { Env } from "@/@types/hono";
import { prisma } from "@/lib/prisma";
import { profilesRoute } from "@/routes/api/v4/users/profiles";

// Opt in with a migrated disposable MySQL database. Never use the app database.
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const datasourceUrl = process.env.PROFILE_TEST_DATABASE_URL;
  return {
    prisma: datasourceUrl ? new PrismaClient({ datasourceUrl }) : undefined,
  };
});

it.runIf(process.env.PROFILE_TEST_DATABASE_URL)(
  "serializes first creation and competing deletes, including rollback on owned content",
  async () => {
    const accountId = crypto.randomUUID();
    const app = new Hono<Env>();
    app.use("*", async (c, next) => {
      c.set("authUserId", accountId);
      await next();
    });
    app.route("/profiles", profilesRoute);
    const create = async (i: number) => {
      const response = await app.request("/profiles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Profile",
          username: `profile_${accountId.slice(0, 12)}_${i}`,
        }),
      });
      expect(response.status).toBe(200);
      return (await response.json()).data as { id: string; isDefault: boolean };
    };
    const remove = async (id: string, replacementId: string) =>
      (
        await app.request(`/profiles/${id}?replacementId=${replacementId}`, {
          method: "DELETE",
        })
      ).status;
    const current = async () =>
      prisma.authUser.findUniqueOrThrow({
        where: { id: accountId },
        include: { profiles: true },
      });
    await prisma.authUser.create({ data: { id: accountId, name: "Test" } });
    try {
      const first = await Promise.all([create(0), create(1)]);
      expect(first.filter((p) => p.isDefault)).toHaveLength(1);
      const [a, b] = first.sort(
        (a, b) => Number(b.isDefault) - Number(a.isDefault),
      );
      expect((await current()).defaultProfileId).toBe(a.id);
      const movie = await prisma.movie.create({
        data: { authorId: a.id, title: "Protected" },
      });
      expect(await remove(a.id, b.id)).toBe(400);
      expect((await current()).defaultProfileId).toBe(a.id);
      await prisma.movie.delete({ where: { id: movie.id } });
      const statuses = await Promise.all([
        remove(a.id, b.id),
        remove(b.id, a.id),
      ]);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      const remaining = await current();
      expect(remaining.profiles).toHaveLength(1);
      expect(remaining.defaultProfileId).toBe(remaining.profiles[0].id);
      for (let i = 2; i <= 12; i++) await create(i);
      expect((await current()).profiles).toHaveLength(12);
    } finally {
      await prisma.movie.deleteMany({ where: { author: { accountId } } });
      await prisma.user.deleteMany({ where: { accountId } });
      await prisma.authUser.delete({ where: { id: accountId } });
      await prisma.$disconnect();
    }
  },
);
