import { zValidator } from "@hono/zod-validator";
import type { Prisma } from "@prisma/client";
import { Hono } from "hono";
import { z } from "zod";
import type { Env, HonoApp } from "@/@types/hono";
import { filterSelf } from "@/lib/filter";
import { prisma } from "@/lib/prisma";
import { NameSchema, UsernameSchema } from "@/utils/inputSchemas";
import { badRequest, forbidden, unauthorized } from "@/utils/response";
import { ok } from "@/utils/response/ok";

const app = new Hono<Env>();
const AccountQuery = z.object({ accountId: z.string().optional() });
async function authorizeAccount(
  authUserId: string | undefined,
  role: string | undefined,
  requested?: string,
) {
  if (!authUserId) unauthorized("Unauthorized");
  if (requested && requested !== authUserId && role !== "ADMIN")
    forbidden("Admin access required");
  return requested || authUserId;
}
// Serialize all membership changes on the same row, even for an empty account.
async function editProfiles<T>(
  accountId: string,
  edit: (tx: Prisma.TransactionClient, defaultId: string | null) => Promise<T>,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<
        { defaultProfileId: string | null }[]
      >`SELECT defaultProfileId FROM AuthUser WHERE id = ${accountId} FOR UPDATE`;
      if (!account) badRequest("Account not found");
      return edit(tx, account.defaultProfileId);
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error) {
      if (error.code === "P2002") badRequest("Username already exists");
      if (error.code === "P2003")
        badRequest("Remove owned content before deleting the profile");
    }
    throw error;
  }
}

async function ownedId(
  tx: Prisma.TransactionClient,
  accountId: string,
  id: string,
) {
  const profile = await tx.user.findUnique({
    where: { id, accountId, kind: "HUMAN" },
    select: { id: true },
  });
  if (!profile) forbidden("Profile does not belong to this account");
  return profile.id;
}

export const profilesRoute = app
  .get("/", zValidator("query", AccountQuery), async (c) => {
    const accountId = await authorizeAccount(
      c.get("authUserId"),
      c.get("account")?.role,
      c.req.valid("query").accountId,
    );
    const account = await prisma.authUser.findUnique({
      where: { id: accountId },
      select: {
        defaultProfileId: true,
        profiles: {
          where: { kind: "HUMAN" },
          include: { profileViewers: { include: { user: true } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
    if (!account) badRequest("Account not found");
    return ok(
      c,
      account.profiles.map((profile) => ({
        ...filterSelf(profile),
        isDefault: profile.id === account.defaultProfileId,
      })),
    );
  })
  .post(
    "/",
    zValidator(
      "json",
      z.object({
        name: NameSchema,
        username: UsernameSchema,
        accountId: z.string().optional(),
      }),
    ),
    async (c) => {
      const { name, username, accountId: requested } = c.req.valid("json");
      const accountId = await authorizeAccount(
        c.get("authUserId"),
        c.get("account")?.role,
        requested,
      );
      const result = await editProfiles(accountId, async (tx, defaultId) => {
        const profile = await tx.user.create({
          data: { name, username, accountId },
        });
        if (!defaultId)
          await tx.authUser.update({
            where: { id: accountId },
            data: { defaultProfileId: profile.id },
          });
        return { ...filterSelf(profile), isDefault: !defaultId };
      });
      return ok(c, result);
    },
  )
  .put("/:id/default", zValidator("query", AccountQuery), async (c) => {
    const accountId = await authorizeAccount(
      c.get("authUserId"),
      c.get("account")?.role,
      c.req.valid("query").accountId,
    );
    await editProfiles(accountId, async (tx) => {
      const id = await ownedId(tx, accountId, c.req.param("id"));
      await tx.authUser.update({
        where: { id: accountId },
        data: { defaultProfileId: id },
      });
    });
    return ok(c, { success: true });
  })
  .delete(
    "/:id",
    zValidator(
      "query",
      AccountQuery.extend({ replacementId: z.string().optional() }),
    ),
    async (c) => {
      const { accountId: requested, replacementId } = c.req.valid("query");
      const accountId = await authorizeAccount(
        c.get("authUserId"),
        c.get("account")?.role,
        requested,
      );
      await editProfiles(accountId, async (tx, defaultId) => {
        const id = await ownedId(tx, accountId, c.req.param("id"));
        if (id === defaultId) {
          if (!replacementId)
            badRequest("Choose a replacement default profile");
          const nextId = await ownedId(tx, accountId, replacementId);
          if (nextId === id) badRequest("Choose another default profile");
          await tx.authUser.update({
            where: { id: accountId },
            data: { defaultProfileId: nextId },
          });
        }
        // Viewer and sender foreign keys cascade. Polymorphic targets do not.
        await tx.accessInvitation.deleteMany({
          where: {
            OR: [
              { targetType: "PROFILE", targetId: id },
              { grantedProfileId: id },
            ],
          },
        });
        await tx.user.delete({ where: { id } });
      });
      return ok(c, { success: true });
    },
  );
export const registerProfilesRoute = (app: HonoApp) => {
  app.route("/", profilesRoute);
};
