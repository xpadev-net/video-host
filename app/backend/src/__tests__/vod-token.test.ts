import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ExternalVodSigningRule } from "../env";
import {
  createVodToken,
  signExternalVodContentUrl,
  signVodContentUrl,
  signVodThumbnailUrl,
  verifyVodToken,
} from "../lib/vod-token";

const key = "uploads/u1/abc.mp4";

describe("vod playback tokens", () => {
  it("verifies for the key it was issued for", () => {
    expect(verifyVodToken(createVodToken(key), key)).toBe(true);
  });

  it("is bound to the key", () => {
    expect(verifyVodToken(createVodToken(key), "uploads/u2/abc.mp4")).toBe(
      false,
    );
  });

  it("expires", () => {
    const token = createVodToken(key, 0);
    expect(verifyVodToken(token, key, 1000)).toBe(true);
    expect(verifyVodToken(token, key, 8 * 3600 * 1000)).toBe(false);
  });

  it("rejects tampering and malformed tokens", () => {
    const [exp, sig] = createVodToken(key).split(".");
    expect(verifyVodToken(`${Number(exp) + 3600}.${sig}`, key)).toBe(false);
    for (const bad of ["", "x", "1.2.3", `${exp}.`, `.${sig}`, "abc.def"]) {
      expect(verifyVodToken(bad, key)).toBe(false);
    }
  });

  it("is stable within an hour so nginx caches stay warm", () => {
    expect(createVodToken(key, 10_000)).toBe(createVodToken(key, 20_000));
  });
});

describe("signVodContentUrl", () => {
  const url = "https://host.example/vod/uploads/u1/abc.mp4/master.m3u8";

  it("inserts the token right after /vod/", () => {
    const signed = signVodContentUrl(url, key);
    const match =
      /^https:\/\/host\.example\/vod\/([^/]+)\/uploads\/u1\/abc\.mp4\/master\.m3u8$/.exec(
        signed,
      );
    expect(match).not.toBeNull();
    expect(verifyVodToken(match?.[1] ?? "", key)).toBe(true);
  });

  it("derives the key from the URL for legacy variants without s3Key", () => {
    const signed = signVodContentUrl(url, null);
    const token = /\/vod\/([^/]+)\//.exec(signed)?.[1] ?? "";
    expect(verifyVodToken(token, key)).toBe(true);
  });

  it("leaves URLs without a derivable key or /vod/ marker alone", () => {
    expect(signVodContentUrl("https://h/vod/odd", null)).toBe(
      "https://h/vod/odd",
    );
    expect(signVodContentUrl("", key)).toBe("");
  });

  it("does not rewrite URLs served by another CDN origin", () => {
    const external =
      "https://cdn.example/archive/vod/media/clip.mp4/master.m3u8";
    expect(signVodContentUrl(external, null)).toBe(external);
    expect(signVodContentUrl(external, "media/clip.mp4")).toBe(external);
  });

  it("does not rewrite prefixed paths on the VOD origin", () => {
    const external =
      "https://host.example/archive/vod/uploads/u1/abc.mp4/master.m3u8";
    expect(signVodContentUrl(external, key)).toBe(external);
  });
});

describe("signVodThumbnailUrl", () => {
  it("signs thumbnail URLs on the VOD origin", () => {
    const signed = signVodThumbnailUrl(
      "https://host.example/vod/thumbnail/uploads/u1/abc.mp4.jpg",
    );
    expect(signed).toMatch(
      /^https:\/\/host\.example\/vod\/thumbnail\/[^/]+\/uploads\/u1\/abc\.mp4\.jpg$/,
    );
  });

  it("leaves thumbnails from another origin alone", () => {
    const external =
      "https://cdn.example/archive/vod/thumbnail/media/clip.mp4.jpg";
    expect(signVodThumbnailUrl(external)).toBe(external);
  });

  it("signs external thumbnail URLs matching EXTERNAL_VOD_SIGNING_RULES", () => {
    const secret = "synthetic-external-secret-0123456789";
    const rule: ExternalVodSigningRule = {
      origin: "https://cdn.example",
      pathPrefix: "/edge/*/",
      scheme: "nginx-secure-link",
      secret,
      ttlSeconds: 6 * 3600,
    };
    const nowMs = 1_700_000_000_000;
    const exp = Math.ceil((nowMs / 1000 + 6 * 3600) / 3600) * 3600;
    const hash = createHash("md5")
      .update(`${exp}/edge/node1/group/clip.mp4 ${secret}`)
      .digest("base64url");
    const thumbnail =
      "https://cdn.example/edge/node1/group/clip.mp4/thumb-5000.jpg";
    expect(
      signVodThumbnailUrl(thumbnail, "https://host.example", [rule], nowMs),
    ).toBe(
      `https://cdn.example/edge/node1/${hash}/${exp}/group/clip.mp4/thumb-5000.jpg`,
    );
  });
});

describe("signExternalVodContentUrl", () => {
  const secret = "synthetic-external-secret-0123456789";
  const rule: ExternalVodSigningRule = {
    origin: "https://cdn.example",
    pathPrefix: "/edge/*/",
    scheme: "nginx-secure-link",
    secret,
    ttlSeconds: 6 * 3600,
  };
  const nowMs = 1_700_000_000_000;
  const expectedExp = Math.ceil((nowMs / 1000 + 6 * 3600) / 3600) * 3600;

  it("inserts an nginx secure_link token after a wildcard prefix", () => {
    const input =
      "https://cdn.example/edge/node1/group/source/clip.mp4/master.m3u8";
    const signed = signExternalVodContentUrl(input, [rule], nowMs);
    const expectedHash = createHash("md5")
      .update(`${expectedExp}/edge/node1/group/source/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/edge/node1/${expectedHash}/${expectedExp}/group/source/clip.mp4/master.m3u8`,
    );
  });

  it("hashes percent-decoded segments while keeping the URL encoded", () => {
    const input =
      "https://cdn.example/edge/node1/group/%E3%81%82/my%20clip.mp4/master.m3u8?v=1#top";
    const signed = signExternalVodContentUrl(input, [rule], nowMs);
    const expectedHash = createHash("md5")
      .update(`${expectedExp}/edge/node1/group/あ/my clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/edge/node1/${expectedHash}/${expectedExp}/group/%E3%81%82/my%20clip.mp4/master.m3u8?v=1#top`,
    );
  });

  it("normalizes rule origins before matching", () => {
    const unnormalizedRule: ExternalVodSigningRule = {
      ...rule,
      origin: "https://CDN.EXAMPLE:443/",
    };
    const input = "https://cdn.example/edge/node1/group/clip.mp4/master.m3u8";
    const signed = signExternalVodContentUrl(input, [unnormalizedRule], nowMs);
    const expectedHash = createHash("md5")
      .update(`${expectedExp}/edge/node1/group/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/edge/node1/${expectedHash}/${expectedExp}/group/clip.mp4/master.m3u8`,
    );
  });

  it("matches literal non-ASCII and space pathPrefix segments against encoded URLs", () => {
    const unicodeRule: ExternalVodSigningRule = {
      ...rule,
      pathPrefix: "/動画/my media/*/",
    };
    const input =
      "https://cdn.example/動画/my media/node1/group/clip.mp4/master.m3u8";
    const signed = signExternalVodContentUrl(input, [unicodeRule], nowMs);
    const expectedHash = createHash("md5")
      .update(`${expectedExp}/動画/my media/node1/group/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/%E5%8B%95%E7%94%BB/my%20media/node1/${expectedHash}/${expectedExp}/group/clip.mp4/master.m3u8`,
    );
  });

  it("keeps the token stable within an hour", () => {
    const input = "https://cdn.example/edge/node1/group/clip.mp4/master.m3u8";
    expect(signExternalVodContentUrl(input, [rule], 10_000)).toBe(
      signExternalVodContentUrl(input, [rule], 20_000),
    );
  });

  it("rounds short TTLs to the minute", () => {
    const shortRule: ExternalVodSigningRule = { ...rule, ttlSeconds: 300 };
    const input = "https://cdn.example/edge/node1/group/clip.mp4/master.m3u8";
    const signed = signExternalVodContentUrl(input, [shortRule], 1_000);
    const expectedShortExp = Math.ceil((1 + 300) / 60) * 60;
    const expectedHash = createHash("md5")
      .update(`${expectedShortExp}/edge/node1/group/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/edge/node1/${expectedHash}/${expectedShortExp}/group/clip.mp4/master.m3u8`,
    );
  });

  it("leaves non-matching origins, prefixes, shallow paths, and traversal segments unchanged", () => {
    const cases = [
      "https://other.example/edge/node1/group/clip.mp4/master.m3u8",
      "https://cdn.example/other/node1/group/clip.mp4/master.m3u8",
      "https://cdn.example/edge/node1/master.m3u8",
      "https://cdn.example/edge/node1/%2e%2e/clip.mp4/master.m3u8",
      "https://cdn.example/edge/node1/group/a%2fb/master.m3u8",
    ];
    for (const input of cases) {
      expect(signExternalVodContentUrl(input, [rule], nowMs)).toBe(input);
    }
  });

  it("supports static root and multi-segment prefixes via signVodContentUrl", () => {
    const rootRule: ExternalVodSigningRule = {
      origin: "https://cdn.example",
      pathPrefix: "/",
      scheme: "nginx-secure-link",
      secret,
      ttlSeconds: 3600,
    };
    const input = "https://cdn.example/clip.mp4/master.m3u8";
    const signed = signVodContentUrl(
      input,
      null,
      "https://host.example",
      [rootRule],
      nowMs,
    );
    const exp = Math.ceil((nowMs / 1000 + 3600) / 3600) * 3600;
    const hash = createHash("md5")
      .update(`${exp}/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://cdn.example/${hash}/${exp}/clip.mp4/master.m3u8`,
    );
  });

  it("does not override deployment VOD origin signing for /vod/ paths", () => {
    const input = "https://host.example/vod/uploads/u1/abc.mp4/master.m3u8";
    const conflictingRule: ExternalVodSigningRule = {
      origin: "https://host.example",
      pathPrefix: "/vod/",
      scheme: "nginx-secure-link",
      secret,
      ttlSeconds: 3600,
    };
    const signed = signVodContentUrl(
      input,
      key,
      "https://host.example",
      [conflictingRule],
      nowMs,
    );
    const token =
      /^https:\/\/host\.example\/vod\/([^/]+)\/uploads\/u1\/abc\.mp4\/master\.m3u8$/.exec(
        signed,
      )?.[1] ?? "";
    expect(verifyVodToken(token, key, nowMs)).toBe(true);
  });

  it("can sign non-/vod/ paths on the deployment VOD origin via external rules", () => {
    const input = "https://host.example/archive/node1/clip.mp4/master.m3u8";
    const archiveRule: ExternalVodSigningRule = {
      origin: "https://host.example",
      pathPrefix: "/archive/*/",
      scheme: "nginx-secure-link",
      secret,
      ttlSeconds: 3600,
    };
    const signed = signVodContentUrl(
      input,
      null,
      "https://host.example",
      [archiveRule],
      nowMs,
    );
    const exp = Math.ceil((nowMs / 1000 + 3600) / 3600) * 3600;
    const hash = createHash("md5")
      .update(`${exp}/archive/node1/clip.mp4 ${secret}`)
      .digest("base64url");
    expect(signed).toBe(
      `https://host.example/archive/node1/${hash}/${exp}/clip.mp4/master.m3u8`,
    );
  });
});
