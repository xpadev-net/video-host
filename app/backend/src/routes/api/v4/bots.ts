import { randomBytes } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import type { Prisma } from "@prisma/client";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Env } from "@/@types/hono";
import { BOT_OIDC_ISSUER_URL } from "@/env";
import { digest, identityDigest, scopes } from "@/lib/bot-auth";
import { prisma } from "@/lib/prisma";
import { NameSchema, UsernameSchema } from "@/utils/inputSchemas";
import {
  badRequest,
  forbidden,
  notFound,
  unauthorized,
} from "@/utils/response";
import { ok } from "@/utils/response/ok";

const credentialFields = {
  id: true,
  name: true,
  kind: true,
  issuer: true,
  subject: true,
  scopes: true,
  createdAt: true,
  expiresAt: true,
  revokedAt: true,
  issuedById: true,
} as const;
const botFields = { id: true, name: true, username: true } as const;
const credentialInput = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("OIDC"), subject: z.string().min(1).max(512) }),
    z.object({ kind: z.literal("API_KEY") }),
  ])
  .and(z.object({ name: NameSchema, scopes, expiresAt: z.iso.datetime() }));

function actor(c: Context<Env>) {
  const account = c.get("account");
  if (!account) unauthorized("Sign in required");
  return account;
}

// One lock per bot orders issuance against manager removal, including when
// the issuer's membership changed while the request was waiting.
async function editBot<T>(
  c: Context<Env>,
  adminOnly: boolean,
  action: (
    tx: Prisma.TransactionClient,
    botId: string,
    issuedById: string,
  ) => Promise<T>,
) {
  const account = actor(c);
  const requested = c.req.param("botId");
  return prisma.$transaction(async (tx) => {
    const [bot] = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM User WHERE id=${requested} AND kind='BOT' FOR UPDATE`;
    if (!bot) notFound("Unknown bot");
    if (
      account.role !== "ADMIN" &&
      (adminOnly ||
        !(await tx.botManager.findUnique({
          where: { botId_accountId: { botId: bot.id, accountId: account.id } },
        })))
    )
      forbidden("Bot management denied");
    return action(tx, bot.id, account.id);
  });
}
const revoke = () => ({ revokedAt: new Date(), identityDigest: null });
export const botsRoute = new Hono<Env>()
  .get("/", async (c) => {
    const account = actor(c);
    const rows = await prisma.user.findMany({
      where: {
        kind: "BOT",
        ...(account.role === "ADMIN"
          ? {}
          : { managers: { some: { accountId: account.id } } }),
      },
      select: {
        ...botFields,
        managers: { select: { account: { select: { id: true, name: true } } } },
        credentials: {
          select: credentialFields,
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { username: "asc" },
    });
    return ok(c, {
      bots: rows.map((row) => ({
        ...row,
        managers: row.managers.map((m) => m.account),
      })),
      oidcIssuer: BOT_OIDC_ISSUER_URL ?? null,
    });
  })
  .post(
    "/",
    zValidator(
      "json",
      z.object({ name: NameSchema, username: UsernameSchema }),
    ),
    async (c) => {
      if (actor(c).role !== "ADMIN") forbidden("Admin access required");
      try {
        return ok(
          c,
          await prisma.user.create({
            data: { ...c.req.valid("json"), kind: "BOT" },
            select: botFields,
          }),
        );
      } catch (error) {
        if (isDuplicate(error)) badRequest("Username already exists");
        throw error;
      }
    },
  )
  .put("/:botId/managers/:accountId", async (c) => {
    const id = c.req.param("accountId");
    await editBot(c, true, async (tx, botId) => {
      const account = await tx.authUser.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!account) notFound("Unknown account");
      const data = { botId, accountId: account.id };
      await tx.botManager.upsert({
        where: { botId_accountId: data },
        create: data,
        update: {},
      });
    });
    return ok(c, { success: true });
  })
  .delete("/:botId/managers/:accountId", async (c) => {
    const accountId = c.req.param("accountId");
    await editBot(c, true, async (tx, botId) => {
      const result = await tx.botManager.deleteMany({
        where: { botId, accountId },
      });
      if (!result.count) notFound("Unknown manager");
      await tx.botCredential.updateMany({
        where: { botId, issuedById: accountId, revokedAt: null },
        data: revoke(),
      });
    });
    return ok(c, { success: true });
  })
  .post(
    "/:botId/credentials",
    zValidator("json", credentialInput),
    async (c) => {
      const input = c.req.valid("json");
      const expiresAt = new Date(input.expiresAt);
      if (expiresAt <= new Date()) badRequest("Expiry must be in the future");
      const apiKey =
        input.kind === "API_KEY"
          ? `vh_${randomBytes(32).toString("base64url")}`
          : undefined;
      const issuer = BOT_OIDC_ISSUER_URL;
      if (input.kind === "OIDC" && !issuer) badRequest("Bot OIDC disabled");
      try {
        const credential = await editBot(c, false, (tx, botId, issuedById) =>
          tx.botCredential.create({
            data: {
              botId,
              issuedById,
              name: input.name,
              kind: input.kind,
              scopes: input.scopes,
              expiresAt,
              ...(input.kind === "OIDC" && issuer
                ? {
                    issuer,
                    subject: input.subject,
                    identityDigest: identityDigest(issuer, input.subject),
                  }
                : { keyDigest: apiKey && digest(apiKey) }),
            },
            select: credentialFields,
          }),
        );
        return ok(c, { credential, apiKey });
      } catch (error) {
        if (isDuplicate(error))
          badRequest("Revoke the existing OIDC registration first");
        throw error;
      }
    },
  )
  .delete("/:botId/credentials/:id", async (c) => {
    const id = c.req.param("id");
    await editBot(c, false, async (tx, botId) => {
      const result = await tx.botCredential.updateMany({
        where: { id, botId, revokedAt: null },
        data: revoke(),
      });
      if (!result.count) notFound("No active credential");
    });
    return ok(c, { success: true });
  });

function isDuplicate(error: unknown) {
  return (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2002"
  );
}
