import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BackendEnvSchema, DEV_DEFAULTS, EnvSchema } from "../env";

const production = (changes: Record<string, string | undefined> = {}) => ({
  NODE_ENV: "production",
  DATABASE_URL: "mysql://video_host:test@db.example.com:3306/video_host",
  BETTER_AUTH_SECRET: "synthetic-test-secret-with-at-least-32-characters",
  BETTER_AUTH_URL: "https://video.example.com",
  FRONTEND_URL: "https://video.example.com",
  AUTH_TRUSTED_PROXY_CIDRS: "10.0.0.2/32, 2001:db8:100::/48",
  CALLBACK_SECRET: "synthetic-callback-secret",
  S3_ACCESS_KEY_ID: "synthetic-access-key",
  S3_SECRET_ACCESS_KEY: "synthetic-secret-key",
  VOD_INTERNAL_SECRET: "synthetic-vod-secret-0123456789abcdef",
  ...changes,
});
const oidc = {
  OIDC_ENABLED: "true",
  OIDC_CLIENT_ID: "test-client",
  OIDC_ISSUER_URL: "https://identity.example.com/realms/video",
};

describe("authentication environment", () => {
  it("keeps the backend environment example in sync with the schema", () => {
    const backendExamplePath = resolve(
      process.cwd(),
      "app/backend/.env.example",
    );
    const examplePath = existsSync(backendExamplePath)
      ? backendExamplePath
      : resolve(process.cwd(), ".env.example");
    const example = readFileSync(examplePath, "utf8");
    const documentedKeys = new Set(
      example
        .split(/\r?\n/)
        .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=/)?.[1])
        .filter((key): key is string => key !== undefined),
    );
    const schemaKeys = new Set(Object.keys(BackendEnvSchema.shape));

    expect([...documentedKeys].sort()).toEqual([...schemaKeys].sort());

    const workspaceRoot = existsSync(
      resolve(process.cwd(), "pnpm-workspace.yaml"),
    )
      ? process.cwd()
      : resolve(process.cwd(), "../..");
    const rootPath = resolve(workspaceRoot, ".env.example");
    const rootExample = readFileSync(rootPath, "utf8");
    const rootKeys = new Set(
      rootExample
        .split(/\r?\n/)
        .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=/)?.[1])
        .filter((key): key is string => key !== undefined),
    );
    expect([...schemaKeys].every((key) => rootKeys.has(key))).toBe(true);

    const rootValues = new Map(
      rootExample
        .split(/\r?\n/)
        .map((line) => line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => [match[1], match[2]]),
    );
    const frontendExample = readFileSync(
      resolve(workspaceRoot, "app/frontend/.env.example"),
      "utf8",
    );
    for (const line of frontendExample.split(/\r?\n/)) {
      const match = line.match(/^(API_UPSTREAM_URL|VITE_[A-Z0-9_]+)=(.*)$/);
      if (match) expect(rootValues.get(match[1])).toBe(match[2]);
    }
  });
  it("requires S3 credentials in production", () => {
    for (const key of ["S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
      expect(EnvSchema.safeParse(production({ [key]: "" })).success).toBe(
        false,
      );
    }
  });
  it("rejects a short VOD secret in production", () => {
    expect(
      EnvSchema.safeParse(production({ VOD_INTERNAL_SECRET: "too-short" }))
        .success,
    ).toBe(false);
  });
  it("accepts complete production configuration", () => {
    expect(EnvSchema.safeParse(production()).success).toBe(true);
  });
  it("defaults VOD_BASE_URL to FRONTEND_URL and requires an origin", () => {
    expect(EnvSchema.parse(production()).VOD_BASE_URL).toBe(
      "https://video.example.com",
    );
    expect(
      EnvSchema.parse(production({ VOD_BASE_URL: "https://vod.example.com" }))
        .VOD_BASE_URL,
    ).toBe("https://vod.example.com");
    expect(
      EnvSchema.safeParse(
        production({ VOD_BASE_URL: "https://cdn.example.com/path" }),
      ).success,
    ).toBe(false);
  });
  it.each([
    "AUTH_TRUSTED_PROXY_CIDRS",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "FRONTEND_URL",
    "CALLBACK_SECRET",
    "VOD_INTERNAL_SECRET",
  ])("requires %s outside development", (key) => {
    expect(EnvSchema.safeParse(production({ [key]: undefined })).success).toBe(
      false,
    );
  });
  it.each([
    "",
    "*",
    "0.0.0.0/0",
    "::/0",
    "::ffff:0.0.0.0/96",
    "10.0.0.2/33",
    "CHANGE_ME_proxy_CIDRs",
  ])("rejects invalid production proxy trust %s", (value) => {
    expect(
      EnvSchema.safeParse(production({ AUTH_TRUSTED_PROXY_CIDRS: value }))
        .success,
    ).toBe(false);
  });
  it("rejects short auth secrets", () => {
    expect(
      EnvSchema.safeParse(production({ BETTER_AUTH_SECRET: "short" })).success,
    ).toBe(false);
  });
  it("rejects development and placeholder production secrets", () => {
    expect(
      EnvSchema.safeParse(
        production({ BETTER_AUTH_SECRET: DEV_DEFAULTS.BETTER_AUTH_SECRET }),
      ).success,
    ).toBe(false);
    expect(
      EnvSchema.safeParse(
        production({
          BETTER_AUTH_SECRET: "CHANGE_ME_at_least_thirty_two_characters",
        }),
      ).success,
    ).toBe(false);
  });
  it("uses development defaults only for explicit parsed development mode", () => {
    const env = EnvSchema.parse({ NODE_ENV: "development" });
    expect(env.BETTER_AUTH_SECRET).toBe(DEV_DEFAULTS.BETTER_AUTH_SECRET);
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");
    expect(EnvSchema.safeParse({}).success).toBe(false);
    expect(EnvSchema.safeParse({ NODE_ENV: "test" }).success).toBe(false);
  });
  it.each([
    "http://video.example.com",
    "https://video.example.com/path",
    "https://user:password@video.example.com",
    "https://video.example.com?x=1",
    "https://video.example.com#fragment",
  ])("rejects unsafe production public origin %s", (value) => {
    expect(
      EnvSchema.safeParse(production({ BETTER_AUTH_URL: value })).success,
    ).toBe(false);
  });
  it("deduplicates exact trusted origins and rejects wildcard matching", () => {
    const env = EnvSchema.parse(
      production({
        AUTH_TRUSTED_ORIGINS:
          "https://video.example.com, https://other.example.com",
        CORS_ORIGIN: "https://third.example.com",
      }),
    );
    expect(env.AUTH_TRUSTED_ORIGINS).toEqual([
      "https://video.example.com",
      "https://other.example.com",
      "https://third.example.com",
    ]);
    expect(
      EnvSchema.safeParse(production({ AUTH_TRUSTED_ORIGINS: "*" })).success,
    ).toBe(false);
  });
  it("defaults to password auth with signup disabled", () => {
    const env = EnvSchema.parse(production());
    expect(env.PASSWORD_AUTH_ENABLED).toBe(true);
    expect(env.SIGNUP_ENABLED).toBe(false);
    expect(env.OIDC_ENABLED).toBe(false);
  });
  it("supports SSO-only mode and rejects no enabled method", () => {
    expect(
      EnvSchema.safeParse(
        production({ ...oidc, PASSWORD_AUTH_ENABLED: "false" }),
      ).success,
    ).toBe(true);
    expect(
      EnvSchema.safeParse(production({ PASSWORD_AUTH_ENABLED: "false" }))
        .success,
    ).toBe(false);
  });
  it("requires OIDC issuer and client ID", () => {
    expect(
      EnvSchema.safeParse(production({ OIDC_ENABLED: "true" })).success,
    ).toBe(false);
  });
  it("requires openid/email scopes and HTTPS discovery", () => {
    expect(
      EnvSchema.safeParse(production({ ...oidc, OIDC_SCOPE: "openid profile" }))
        .success,
    ).toBe(false);
    expect(
      EnvSchema.safeParse(
        production({ ...oidc, OIDC_ISSUER_URL: "http://identity.example.com" }),
      ).success,
    ).toBe(false);
    expect(
      EnvSchema.safeParse(production({ ...oidc, OIDC_ALLOW_HTTP: "true" }))
        .success,
    ).toBe(false);
  });
  it("allows local HTTP IdP only when explicitly enabled in development", () => {
    expect(
      EnvSchema.safeParse({
        NODE_ENV: "development",
        ...oidc,
        OIDC_ALLOW_HTTP: "true",
        OIDC_ISSUER_URL: "http://localhost:4000",
      }).success,
    ).toBe(true);
  });
  it("tolerates empty disabled OIDC settings", () => {
    expect(
      EnvSchema.safeParse(
        production({ OIDC_ISSUER_URL: "", OIDC_CLIENT_ID: "", OIDC_SCOPE: "" }),
      ).success,
    ).toBe(true);
  });
  it("parses and validates EXTERNAL_VOD_SIGNING_RULES", () => {
    expect(EnvSchema.parse(production()).EXTERNAL_VOD_SIGNING_RULES).toEqual(
      [],
    );
    const valid = JSON.stringify([
      {
        origin: "https://cdn.example.com",
        pathPrefix: "/media/*/",
        secret: "synthetic-external-secret-0123456789abcdef",
      },
    ]);
    expect(
      EnvSchema.parse(production({ EXTERNAL_VOD_SIGNING_RULES: valid }))
        .EXTERNAL_VOD_SIGNING_RULES,
    ).toEqual([
      {
        origin: "https://cdn.example.com",
        pathPrefix: "/media/*/",
        scheme: "nginx-secure-link",
        secret: "synthetic-external-secret-0123456789abcdef",
        ttlSeconds: 21600,
      },
    ]);
    const invalidCases = [
      "not-json",
      JSON.stringify({ origin: "https://cdn.example.com" }),
      JSON.stringify([
        {
          origin: "http://cdn.example.com",
          pathPrefix: "/media/",
          secret: "synthetic-external-secret-0123456789abcdef",
        },
      ]),
      JSON.stringify([
        {
          origin: "https://cdn.example.com",
          pathPrefix: "/media",
          secret: "synthetic-external-secret-0123456789abcdef",
        },
      ]),
      JSON.stringify([
        {
          origin: "https://cdn.example.com",
          pathPrefix: "/media-*/",
          secret: "synthetic-external-secret-0123456789abcdef",
        },
      ]),
      JSON.stringify([
        {
          origin: "https://cdn.example.com",
          pathPrefix: "/media/",
          secret: "too-short",
        },
      ]),
      JSON.stringify([
        {
          origin: "https://cdn.example.com",
          pathPrefix: "/media/",
          secret: "CHANGE_ME_synthetic_placeholder_secret_123456",
        },
      ]),
    ];
    for (const rules of invalidCases) {
      expect(
        EnvSchema.safeParse(production({ EXTERNAL_VOD_SIGNING_RULES: rules }))
          .success,
      ).toBe(false);
    }
  });
});
