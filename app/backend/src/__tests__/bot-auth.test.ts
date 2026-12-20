import { Hono } from "hono";
import { generateKeyPair, SignJWT } from "jose";
import { beforeEach, expect, it, vi } from "vitest";
import type { Env } from "@/@types/hono";
import { digest, identityDigest } from "@/lib/bot-auth";
import { handleAuth } from "@/middleware/auth";

const mocks = vi.hoisted(() => ({ find: vi.fn(), key: vi.fn() }));
vi.mock("@/env", () => ({
  BOT_OIDC_ISSUER_URL: "https://issuer.test",
  BOT_OIDC_JWKS_URL: "https://issuer.test/keys",
  BOT_OIDC_AUDIENCE: "video-bots",
}));
vi.mock("jose", async (importOriginal) => ({
  ...(await importOriginal<typeof import("jose")>()),
  createRemoteJWKSet: () => mocks.key,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { botCredential: { findUnique: mocks.find } },
}));
vi.mock("@/lib/auth", () => ({ auth: {} }));
const app = new Hono<Env>();
handleAuth(app);
app.all("*", (c) => c.json(c.get("user")));
const bot = { id: "bot1", kind: "BOT", accountId: null };
const record = {
  bot,
  createdAt: new Date(Date.now() - 60000),
  expiresAt: new Date(Date.now() + 60000),
  scopes: ["movie:upload"],
};
const key = `vh_${"A".repeat(43)}`;
function request(
  method: string,
  path: string,
  token = key,
  headers: Record<string, string> = {},
) {
  return app.request(`/api/v4/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...headers },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.find.mockResolvedValue(record);
});
it("permits only scoped movie operations and keeps credential data private", async () => {
  for (const path of [
    "upload/init",
    "upload/movie/url",
    "upload/movie/complete",
  ]) {
    const res = await request("POST", path);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...bot, role: "USER" });
  }
  expect(mocks.find).toHaveBeenCalledWith({
    where: { kind: "API_KEY", keyDigest: digest(key) },
    include: { bot: true },
  });
  for (const [method, path] of [
    ["GET", "movies"],
    ["GET", "users/me"],
    ["PATCH", "movies/1"],
    ["DELETE", "movies/1"],
    ["POST", "bots"],
    ["POST", "accounts"],
  ])
    expect((await request(method, path)).status).toBe(403);
  mocks.find.mockResolvedValue({ ...record, scopes: ["movie:update"] });
  expect((await request("PATCH", "movies/1")).status).toBe(200);
  expect((await request("GET", "movies/1")).status).toBe(403);
});
it("rejects mixed identities, expired and revoked credentials", async () => {
  for (const header of [
    "cookie",
    "x-account-id",
    "x-profile-id",
    "x-admin-mode",
  ])
    expect(
      (await request("POST", "upload/init", key, { [header]: "other" })).status,
    ).toBe(401);
  expect(mocks.find).not.toHaveBeenCalled();
  for (const change of [
    { expiresAt: new Date(0) },
    { revokedAt: new Date() },
    { bot: { kind: "HUMAN" } },
  ]) {
    mocks.find.mockResolvedValue({ ...record, ...change });
    expect((await request("POST", "upload/init")).status).toBe(401);
  }
});
it("verifies a local workload signature and exact claims before lookup", async () => {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  mocks.key.mockResolvedValue(publicKey);
  mocks.find.mockResolvedValue({ ...record, scopes: ["movie:read"] });
  const now = Math.floor(Date.now() / 1000);
  const sign = (claims: Record<string, unknown>) =>
    new SignJWT({
      iss: "https://issuer.test",
      sub: "Job",
      aud: "video-bots",
      iat: now,
      exp: now + 120,
      ...claims,
    })
      .setProtectedHeader({ alg: "ES256" })
      .sign(privateKey);
  for (const bad of [
    { iss: "https://other.test" },
    { aud: "browser" },
    { aud: ["browser", "video-bots"] },
    { exp: now - 1 },
    { exp: now + 3600 },
    { iat: now + 10 },
    { sub: "" },
  ]) {
    expect((await request("GET", "movies", await sign(bad))).status).toBe(401);
  }
  mocks.key.mockResolvedValueOnce((await generateKeyPair("ES256")).publicKey);
  expect((await request("GET", "movies", await sign({}))).status).toBe(401);
  expect(mocks.find).not.toHaveBeenCalled();
  for (const iat of [now - 2, now - 1, now - 0.5]) {
    mocks.find.mockResolvedValueOnce({
      ...record,
      createdAt: new Date((now - 1) * 1000),
      scopes: ["movie:read"],
    });
    expect((await request("GET", "movies", await sign({ iat }))).status).toBe(
      401,
    );
  }
  expect((await request("GET", "movies", await sign({}))).status).toBe(200);
  expect(mocks.find).toHaveBeenCalledWith({
    where: {
      kind: "OIDC",
      identityDigest: identityDigest("https://issuer.test", "Job"),
    },
    include: { bot: true },
  });
});
