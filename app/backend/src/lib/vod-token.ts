import { createHash, createHmac } from "node:crypto";
import {
  EXTERNAL_VOD_SIGNING_RULES,
  type ExternalVodSigningRule,
  VOD_BASE_URL,
  VOD_INTERNAL_SECRET,
} from "@/env";
import { safeEqual } from "@/utils/safeEqual";

// How long a playback URL keeps working, at least. Expiry is rounded up to the
// hour so every response in the same hour carries the same token and nginx's
// per-URL caches stay effective.
const VOD_TOKEN_TTL_SECONDS = 6 * 3600;
const EXPIRY_GRANULARITY_SECONDS = 3600;

const signature = (s3Key: string, exp: number): string =>
  createHmac("sha256", VOD_INTERNAL_SECRET)
    .update(`vod-playback\n${exp}\n${s3Key}`)
    .digest("base64url");

/** Token granting playback of exactly one s3Key until its embedded expiry. */
export const createVodToken = (s3Key: string, nowMs = Date.now()): string => {
  const exp =
    Math.ceil(
      (nowMs / 1000 + VOD_TOKEN_TTL_SECONDS) / EXPIRY_GRANULARITY_SECONDS,
    ) * EXPIRY_GRANULARITY_SECONDS;
  return `${exp}.${signature(s3Key, exp)}`;
};

export const verifyVodToken = (
  token: string,
  s3Key: string,
  nowMs = Date.now(),
): boolean => {
  const [expPart, sig, ...rest] = token.split(".");
  if (!expPart || !sig || rest.length > 0 || !/^\d+$/.test(expPart)) {
    return false;
  }
  const exp = Number(expPart);
  if (!Number.isSafeInteger(exp) || exp * 1000 <= nowMs) {
    return false;
  }
  return safeEqual(sig, signature(s3Key, exp));
};

/**
 * Turns the stored `<origin>/vod/<key>/master.m3u8` into
 * `<origin>/vod/<token>/<key>/master.m3u8`. HLS segment URLs are relative to
 * the playlist, so they inherit the token. Only call this for callers already
 * allowed to watch the movie.
 */
const keyFromContentUrl = (path: string): string | null => {
  const suffix = "/master.m3u8";
  if (!path.endsWith(suffix)) {
    return null;
  }
  try {
    return path
      .slice(0, -suffix.length)
      .split("/")
      .map(decodeURIComponent)
      .join("/");
  } catch {
    return null;
  }
};

const isDeploymentVodUrl = (
  url: URL,
  vodBaseUrl: string,
  marker: string,
): boolean => {
  try {
    return (
      url.origin === new URL(vodBaseUrl).origin &&
      url.pathname.startsWith(marker)
    );
  } catch {
    return false;
  }
};

const decodePathSegments = (segments: string[]): string[] | null => {
  const decoded: string[] = [];
  for (const segment of segments) {
    let value: string;
    try {
      value = decodeURIComponent(segment);
    } catch {
      return null;
    }
    if (
      !value ||
      value === "." ||
      value === ".." ||
      value.includes("/") ||
      value.includes("\0")
    ) {
      return null;
    }
    decoded.push(value);
  }
  return decoded;
};

const matchPrefixPattern = (
  pathname: string,
  pathPrefix: string,
): {
  encodedPrefix: string;
  decodedPrefix: string;
  restSegments: string[];
} | null => {
  if (!pathname.startsWith("/")) return null;
  const pathSegments = pathname.slice(1).split("/");
  const patternSegments =
    pathPrefix === "/" ? [] : pathPrefix.slice(1, -1).split("/");

  if (pathSegments.length <= patternSegments.length) return null;

  const matchedPrefixSegments = pathSegments.slice(0, patternSegments.length);
  const decodedPrefixSegments = decodePathSegments(matchedPrefixSegments);
  if (!decodedPrefixSegments) return null;

  for (let i = 0; i < patternSegments.length; i += 1) {
    const pattern = patternSegments[i];
    if (pattern === "*") continue;
    let decodedPattern: string;
    try {
      decodedPattern = decodeURIComponent(pattern);
    } catch {
      return null;
    }
    if (decodedPattern !== decodedPrefixSegments[i]) {
      return null;
    }
  }

  return {
    encodedPrefix:
      matchedPrefixSegments.length === 0
        ? "/"
        : `/${matchedPrefixSegments.join("/")}/`,
    decodedPrefix:
      decodedPrefixSegments.length === 0
        ? "/"
        : `/${decodedPrefixSegments.join("/")}/`,
    restSegments: pathSegments.slice(patternSegments.length),
  };
};

/**
 * Signs an external VOD URL matching one of the configured rules.
 * The signed scope is the directory containing the manifest filename (everything
 * between the matched `pathPrefix` and the last path segment), and the token is
 * inserted immediately after `pathPrefix` so relative HLS segment URIs inherit it.
 */
export const signExternalVodContentUrl = (
  contentUrl: string,
  rules: readonly ExternalVodSigningRule[] = EXTERNAL_VOD_SIGNING_RULES,
  nowMs = Date.now(),
): string => {
  if (rules.length === 0) return contentUrl;
  let url: URL;
  try {
    url = new URL(contentUrl);
  } catch {
    return contentUrl;
  }

  for (const rule of rules) {
    let ruleOrigin: string;
    try {
      ruleOrigin = new URL(rule.origin).origin;
    } catch {
      continue;
    }
    if (ruleOrigin !== url.origin) continue;
    const matched = matchPrefixPattern(url.pathname, rule.pathPrefix);
    if (!matched || matched.restSegments.length < 2) continue;

    const scopeSegments = matched.restSegments.slice(0, -1);
    const fileSegment = matched.restSegments.at(-1);
    if (!fileSegment) continue;

    const decodedScopeSegments = decodePathSegments(scopeSegments);
    if (!decodedScopeSegments || !decodePathSegments([fileSegment])) continue;

    const decodedScope = decodedScopeSegments.join("/");
    const granularity = rule.ttlSeconds >= 3600 ? 3600 : 60;
    const exp =
      Math.ceil((nowMs / 1000 + rule.ttlSeconds) / granularity) * granularity;

    // Matches nginx ngx_http_secure_link_module: base64url(MD5("<exp><uri_prefix><scope> <secret>"))
    const hash = createHash("md5")
      .update(`${exp}${matched.decodedPrefix}${decodedScope} ${rule.secret}`)
      .digest("base64url");

    const signedPath = `${matched.encodedPrefix}${hash}/${exp}/${scopeSegments.join("/")}/${fileSegment}`;
    return `${url.origin}${signedPath}${url.search}${url.hash}`;
  }

  return contentUrl;
};

export const signVodContentUrl = (
  contentUrl: string,
  s3Key: string | null | undefined,
  vodBaseUrl = VOD_BASE_URL,
  externalRules: readonly ExternalVodSigningRule[] = EXTERNAL_VOD_SIGNING_RULES,
  nowMs = Date.now(),
): string => {
  const marker = "/vod/";
  let url: URL;
  try {
    url = new URL(contentUrl);
  } catch {
    return contentUrl;
  }
  if (!isDeploymentVodUrl(url, vodBaseUrl, marker)) {
    return signExternalVodContentUrl(contentUrl, externalRules, nowMs);
  }
  const index = contentUrl.indexOf(marker);
  if (index === -1) {
    return contentUrl;
  }
  const split = index + marker.length;
  // Variants created before `s3Key` was stored have it NULL, but their URL
  // still embeds the key: <origin>/vod/<key>/master.m3u8.
  const key = s3Key || keyFromContentUrl(contentUrl.slice(split));
  if (!key) {
    return contentUrl;
  }
  return `${contentUrl.slice(0, split)}${createVodToken(key, nowMs)}/${contentUrl.slice(split)}`;
};

/** Build a stable unsigned thumbnail path from the corresponding playback URL. */
export const createVodThumbnailUrl = (
  contentUrl: string,
  thumbnailKey: string,
): string | null => {
  try {
    const url = new URL(contentUrl);
    const marker = "/vod/";
    const index = url.pathname.indexOf(marker);
    if (index === -1 || !thumbnailKey) return null;
    const vodPrefix = url.pathname.slice(0, index + marker.length - 1);
    const encodedKey = thumbnailKey
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    return `${url.origin}${vodPrefix}/thumbnail/${encodedKey}`;
  } catch {
    return null;
  }
};

/** Add a fresh bearer token when returning a thumbnail URL to a viewer. */
export const signVodThumbnailUrl = (
  thumbnailUrl?: string | null,
  vodBaseUrl = VOD_BASE_URL,
  externalRules: readonly ExternalVodSigningRule[] = EXTERNAL_VOD_SIGNING_RULES,
  nowMs = Date.now(),
): string | null => {
  if (!thumbnailUrl) return thumbnailUrl ?? null;
  try {
    const url = new URL(thumbnailUrl);
    const marker = "/vod/thumbnail/";
    if (!isDeploymentVodUrl(url, vodBaseUrl, marker)) {
      return signExternalVodContentUrl(thumbnailUrl, externalRules, nowMs);
    }
    const index = url.pathname.indexOf(marker);
    const encodedKey = url.pathname.slice(index + marker.length);
    const key = encodedKey.split("/").map(decodeURIComponent).join("/");
    if (!key) return thumbnailUrl;
    const prefix = url.pathname.slice(0, index + marker.length);
    const token = createVodToken(key, nowMs);
    const path = key.split("/").map(encodeURIComponent).join("/");
    return `${url.origin}${prefix}${token}/${path}`;
  } catch {
    return thumbnailUrl;
  }
};
