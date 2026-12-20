import { createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import {
  BOT_OIDC_AUDIENCE,
  BOT_OIDC_ISSUER_URL,
  BOT_OIDC_JWKS_URL,
} from "@/env";
import { prisma } from "@/lib/prisma";
import { forbidden, unauthorized } from "@/utils/response";

export const scopes = z
  .array(z.enum(["movie:upload", "movie:read", "movie:update"]))
  .min(1)
  .max(3);
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const identityDigest = (issuer: string, subject: string) =>
  digest(JSON.stringify([issuer, subject]));

let keys: ReturnType<typeof createRemoteJWKSet> | undefined;
async function lookup(token: string) {
  if (/^vh_[A-Za-z0-9_-]{43}$/.test(token))
    return { where: { keyDigest: digest(token), kind: "API_KEY" as const } };
  if (!BOT_OIDC_ISSUER_URL || !BOT_OIDC_JWKS_URL || !BOT_OIDC_AUDIENCE)
    unauthorized("Invalid bot token");
  keys ??= createRemoteJWKSet(new URL(BOT_OIDC_JWKS_URL));
  const { payload } = await jwtVerify(token, keys, {
    algorithms: ["RS256", "ES256"],
    issuer: BOT_OIDC_ISSUER_URL,
    audience: BOT_OIDC_AUDIENCE,
    requiredClaims: ["iat", "exp", "sub"],
    maxTokenAge: 600,
  }).catch(() => unauthorized("Invalid bot token"));
  if (
    typeof payload.sub !== "string" ||
    !payload.sub ||
    payload.aud !== BOT_OIDC_AUDIENCE ||
    typeof payload.exp !== "number" ||
    typeof payload.iat !== "number" ||
    payload.exp - payload.iat > 600
  )
    unauthorized("Invalid bot token");
  return {
    issuedAt: Math.floor(payload.iat),
    tokenExpiry: payload.exp * 1000,
    where: {
      identityDigest: identityDigest(BOT_OIDC_ISSUER_URL, payload.sub),
      kind: "OIDC" as const,
    },
  };
}

function requiredScope(method: string, path: string) {
  if (method === "GET" && /^\/api\/v4\/movies(?:\/[^/]+)?$/.test(path))
    return "movie:read";
  if (
    method === "POST" &&
    /^\/api\/v4\/upload\/(?:init|[^/]+\/(?:url|complete))$/.test(path)
  )
    return "movie:upload";
  if (method === "PATCH" && /^\/api\/v4\/movies\/[^/]+$/.test(path))
    return "movie:update";
  return null;
}
export async function authenticateBot(
  headers: Headers,
  method: string,
  path: string,
) {
  const token = /^Bearer ([^\s,]+)$/i.exec(
    headers.get("authorization") ?? "",
  )?.[1];
  if (
    !token ||
    ["cookie", "x-profile-id", "x-account-id", "x-admin-mode"].some((key) =>
      headers.has(key),
    )
  )
    unauthorized("Expected a bot token alone");
  const { where, issuedAt, tokenExpiry } = await lookup(token);
  const record = await prisma.botCredential.findUnique({
    where,
    include: { bot: true },
  });
  if (
    !record ||
    record.revokedAt ||
    (issuedAt !== undefined &&
      issuedAt <= Math.floor(record.createdAt.getTime() / 1000)) ||
    record.expiresAt <= new Date() ||
    record.bot.kind !== "BOT"
  )
    unauthorized("Invalid bot credential");
  const scope = requiredScope(method, path);
  const granted = scopes.safeParse(record.scopes);
  if (!scope || !granted.success || !granted.data.includes(scope))
    forbidden("Bot scope required");
  return {
    user: { ...record.bot, role: "USER" as const },
    expiresAt: Math.min(record.expiresAt.getTime(), tokenExpiry ?? Infinity),
  };
}
