import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@/@types/account";
import type { Env } from "@/@types/hono";

const database = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  authUser: {
    count: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
  user: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: database }));

import { accountsRoute } from "@/routes/api/v4/accounts";
import { profilesRoute } from "@/routes/api/v4/users/profiles";

function app(role: "ADMIN" | "USER" = "USER", withProfile = true) {
  const instance = new Hono<Env>();
  instance.use("*", async (c, next) => {
    c.set("authUserId", "own-account");
    c.set("account", { id: "own-account", name: "Account", role });
    if (withProfile)
      c.set("user", {
        id: "own-profile",
        accountId: "own-account",
        role,
      } as User);
    await next();
  });
  instance.route("/accounts", accountsRoute);
  instance.route("/profiles", profilesRoute);
  return instance;
}
const post = (data: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(data),
});
beforeEach(() => {
  vi.clearAllMocks();
  database.$transaction.mockImplementation((operation) =>
    Array.isArray(operation) ? Promise.all(operation) : operation(database),
  );
});
describe("accounts and profiles", () => {
  it("returns account identity without a profile or administrator role", async () => {
    const response = await app("USER", false).request("/accounts/me");
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      id: "own-account",
      name: "Account",
      role: "USER",
    });
  });
  it.each(["/accounts", "/accounts/other"])(
    "requires admin access for %s",
    async (path) => {
      expect((await app().request(path)).status).toBe(403);
      expect(database.authUser.count).not.toHaveBeenCalled();
      expect(database.authUser.findMany).not.toHaveBeenCalled();
      expect(database.authUser.findUnique).not.toHaveBeenCalled();
    },
  );
  it("returns a bounded page of account summaries without loading profile rows", async () => {
    const account = {
      id: "a",
      name: "Shared",
      role: "USER",
      createdAt: "2026-01-01",
    };
    database.authUser.count.mockResolvedValueOnce(52);
    database.authUser.findMany.mockResolvedValueOnce([
      { ...account, _count: { profiles: 3 } },
    ]);
    const response = await app("ADMIN", false).request("/accounts");
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      page: 1,
      limit: 20,
      totalCount: 52,
      items: [{ ...account, profileCount: 3 }],
    });
    expect(database.authUser.findMany).toHaveBeenCalledWith({
      where: {},
      skip: 0,
      take: 20,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
        _count: { select: { profiles: { where: { kind: "HUMAN" } } } },
      },
    });
  });
  it("filters account and profile fields before counting and paging", async () => {
    database.authUser.count.mockResolvedValueOnce(23);
    database.authUser.findMany.mockResolvedValueOnce([]);
    const response = await app("ADMIN").request(
      "/accounts?q=%20abc_def%20&page=4&limit=10",
    );
    expect((await response.json()).data).toEqual({
      page: 4,
      limit: 10,
      items: [],
      totalCount: 23,
    });
    const contains = "abc\\_def";
    const where = {
      OR: [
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
      ],
    };
    expect(database.authUser.count).toHaveBeenCalledWith({ where });
    expect(database.authUser.findMany.mock.calls[0][0]).toMatchObject({
      where,
      skip: 30,
      take: 10,
    });
  });
  it.each([
    "page=0",
    "page=1.5",
    "page=2147483647",
    "limit=0",
    "limit=201",
    `q=${"a".repeat(192)}`,
  ])("rejects invalid directory input %s", async (query) => {
    expect((await app("ADMIN").request(`/accounts?${query}`)).status).toBe(400);
    expect(database.authUser.findMany).not.toHaveBeenCalled();
    expect(database.authUser.count).not.toHaveBeenCalled();
  });
  it("loads profiles for the requested account only and reports missing targets", async () => {
    const account = {
      id: "target",
      name: "Account",
      profiles: [{ id: "a", name: "A", username: "aaa" }],
    };
    database.authUser.findUnique
      .mockResolvedValueOnce(account)
      .mockResolvedValueOnce(null);
    const server = app("ADMIN", false);
    const response = await server.request("/accounts/target");
    expect((await response.json()).data).toEqual(account);
    expect(database.authUser.findUnique).toHaveBeenCalledWith({
      where: { id: "target" },
      select: {
        id: true,
        name: true,
        role: true,
        createdAt: true,
        profiles: {
          where: { kind: "HUMAN" },
          select: { id: true, name: true, username: true },
        },
      },
    });
    expect((await server.request("/accounts/missing")).status).toBe(404);
  });
  it("creates an account and its first profile together", async () => {
    database.authUser.create.mockResolvedValue({
      id: "account",
      profiles: [{ id: "profile" }],
    });
    expect(
      (
        await app("ADMIN").request(
          "/accounts",
          post({ name: "Shared", username: "shared" }),
        )
      ).status,
    ).toBe(200);
    expect(database.authUser.update).toHaveBeenCalledWith({
      where: { id: "account" },
      data: { defaultProfileId: "profile" },
    });
    expect(database.authUser.create.mock.calls[0][0].data).toMatchObject({
      name: "Shared",
      profiles: { create: { name: "Shared", username: "shared" } },
    });
  });
  it("lists only HUMAN profiles for an account", async () => {
    const profile = {
      id: "a",
      name: "A",
      username: "aaa",
      role: "USER",
      visibility: "PUBLIC",
    };
    database.authUser.findUnique.mockResolvedValueOnce({
      defaultProfileId: "a",
      profiles: [profile],
    });
    const response = await app("ADMIN", false).request(
      "/profiles?accountId=target",
    );
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual([
      {
        id: "a",
        name: "A",
        username: "aaa",
        role: "USER",
        visibility: "PUBLIC",
        isDefault: true,
      },
    ]);
    expect(database.authUser.findUnique).toHaveBeenCalledWith({
      where: { id: "target" },
      select: {
        defaultProfileId: true,
        profiles: {
          where: { kind: "HUMAN" },
          include: { profileViewers: { include: { user: true } } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      },
    });
  });
  it("denies access to another account's profiles for ordinary accounts", async () => {
    expect((await app().request("/profiles?accountId=other")).status).toBe(403);
    expect(
      (
        await app("USER", false).request(
          "/profiles",
          post({ name: "Profile", username: "profile", accountId: "other" }),
        )
      ).status,
    ).toBe(403);
    expect(database.user.create).not.toHaveBeenCalled();
  });
  it("creates every profile with the same direct account relation", async () => {
    database.$queryRaw.mockResolvedValue([{ defaultProfileId: null }]);
    database.user.create.mockResolvedValue({
      id: "new",
      name: "Profile",
      username: "profile",
      avatarUrl: null,
    });
    expect(
      (
        await app("USER", false).request(
          "/profiles",
          post({ name: "Profile", username: "profile" }),
        )
      ).status,
    ).toBe(200);
    expect(database.user.create).toHaveBeenCalledWith({
      data: { name: "Profile", username: "profile", accountId: "own-account" },
    });
  });
  it("rejects foreign defaults and invalid replacements before mutation", async () => {
    database.$queryRaw.mockResolvedValue([{ defaultProfileId: "only" }]);
    database.user.findUnique.mockImplementation(({ where }) =>
      where.id === "only" ? { id: "only" } : null,
    );
    expect(
      (await app().request("/profiles/foreign/default", { method: "PUT" }))
        .status,
    ).toBe(403);
    expect(
      (await app().request("/profiles/only", { method: "DELETE" })).status,
    ).toBe(400);
    expect(
      (
        await app().request("/profiles/only?replacementId=only", {
          method: "DELETE",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await app().request("/profiles/only?replacementId=foreign", {
          method: "DELETE",
        })
      ).status,
    ).toBe(403);
    expect(database.authUser.update).not.toHaveBeenCalled();
  });
  it("rejects a case variant of the authenticated account ID", async () => {
    database.$queryRaw.mockResolvedValue([{ id: "own-account" }]);
    expect(
      (
        await app("ADMIN").request("/accounts/OWN-ACCOUNT", {
          method: "DELETE",
        })
      ).status,
    ).toBe(400);
    expect(database.user.deleteMany).not.toHaveBeenCalled();
  });
  it("prevents deleting the authenticated account", async () => {
    expect(
      (
        await app("ADMIN").request("/accounts/own-account", {
          method: "DELETE",
        })
      ).status,
    ).toBe(400);
    expect(database.$transaction).not.toHaveBeenCalled();
  });
});
