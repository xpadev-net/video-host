import { Hono } from "hono";
import { expect, it, vi } from "vitest";
import type { Env } from "@/@types/hono";
import { authenticateBot } from "@/lib/bot-auth";
import { prisma } from "@/lib/prisma";
import { botsRoute } from "@/routes/api/v4/bots";

vi.mock("@/env", () => ({ BOT_OIDC_ISSUER_URL: "https://issuer.test" }));
vi.mock("@/lib/prisma", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const datasourceUrl = process.env.PROFILE_TEST_DATABASE_URL;
  return {
    prisma: datasourceUrl ? new PrismaClient({ datasourceUrl }) : undefined,
  };
});
it.runIf(process.env.PROFILE_TEST_DATABASE_URL)(
  "isolates manager authority and revokes issued credentials",
  async () => {
    const admin = crypto.randomUUID(),
      manager = crypto.randomUUID();
    const username = `bot${admin.slice(0, 8)}`;
    const app = new Hono<Env>();
    app.use("*", async (c, next) => {
      const id = c.req.header("actor") ?? manager;
      c.set("account", { id, name: id, role: id === admin ? "ADMIN" : "USER" });
      await next();
    });
    app.route("/bots", botsRoute);
    const send = (
      method: string,
      path: string,
      actor = manager,
      body?: unknown,
    ) =>
      app.request(`/bots${path}`, {
        method,
        headers: { actor, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    await prisma.authUser.createMany({
      data: [admin, manager].map((id) => ({ id, name: id })),
    });
    try {
      const body = { username, name: "Bot" };
      expect((await send("POST", "", manager, body)).status).toBe(403);
      const bot = (await (await send("POST", "", admin, body)).json()).data.id;
      const assignment = `/${bot}/managers/${manager}`;
      const credentials = `/${bot}/credentials`;
      const issue = (kind = "API_KEY", subject?: string) =>
        send("POST", credentials, manager, {
          kind,
          subject,
          name: "Recorder",
          scopes: ["movie:upload"],
          expiresAt: new Date(Date.now() + 60000),
        });
      expect((await issue()).status).toBe(403);
      expect((await send("PUT", assignment)).status).toBe(403);
      expect((await send("PUT", assignment, admin)).status).toBe(200);
      const { apiKey, credential } = (await (await issue()).json()).data;
      const auth = () =>
        authenticateBot(
          new Headers({ authorization: `Bearer ${apiKey}` }),
          "POST",
          "/api/v4/upload/init",
        );
      expect((await auth()).user.id).toBe(bot);
      const list = await (await send("GET", "")).text();
      expect(list).not.toContain(apiKey);
      expect(list).not.toContain("Digest");
      expect(
        (await send("DELETE", `${credentials}/${credential.id}`)).status,
      ).toBe(200);
      await expect(auth()).rejects.toMatchObject({ status: 401 });
      expect((await issue("OIDC", "Job")).status).toBe(200);
      expect((await issue("OIDC", "Job")).status).toBe(400);
      expect((await issue("OIDC", "job")).status).toBe(200);
      await Promise.all([issue(), send("DELETE", assignment, admin)]);
      expect(
        await prisma.botCredential.count({
          where: { botId: bot, revokedAt: null },
        }),
      ).toBe(0);
      expect((await issue()).status).toBe(403);
      expect((await (await send("GET", "")).json()).data.bots).toEqual([]);
    } finally {
      await prisma.user.deleteMany({ where: { username, kind: "BOT" } });
      await prisma.authUser.deleteMany({
        where: { id: { in: [admin, manager] } },
      });
      await prisma.$disconnect();
    }
  },
);
