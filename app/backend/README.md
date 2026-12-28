# Video Host backend

Hono/Node.js 22.23.4, Prisma 6, MySQL 8, and Better Auth 1.7.7. Browser authentication uses database-backed HttpOnly cookies. Redis remains for video jobs/progress, not authentication sessions or OIDC state.

## Local development

Use Node 22.23.4 and the pinned pnpm 10.25.0. Copy `app/backend/.env.example` to `app/backend/.env` and set `DATABASE_URL` to a disposable MySQL database before starting the backend. From the repository root:

    pnpm install --frozen-lockfile
    pnpm -F @video-host/backend prisma:generate
    NODE_ENV=development PORT=3001 DATABASE_URL=mysql://... pnpm dev:backend
    API_UPSTREAM_URL=http://127.0.0.1:3001 pnpm dev:frontend

The frontend runs on http://localhost:3000. Leave `VITE_API_ENDPOINT` empty; the Vite and production Nitro proxies forward only `/api/auth/*` and `/api/v4/*` to the server-only `API_UPSTREAM_URL`. Set `BETTER_AUTH_URL` and `FRONTEND_URL` to the browser's exact origin (http://localhost:3000), not the upstream backend address. Access the same hostname consistently: localhost and 127.0.0.1 are different cookie origins.

The root Compose file provides a disposable MySQL 8.4 database on `127.0.0.1:3306`; wait for its health check, then run `pnpm -F @video-host/backend exec prisma migrate deploy` before starting the backend directly. The container entrypoint holds a MySQL advisory lock on a dedicated connection while applying pending migrations, releases the lock, and only then serves requests. This serializes migration attempts from replicas starting together. Prisma CLI and the MySQL driver are included in the production image for this step. You can also point `DATABASE_URL` at another disposable MySQL 8 database. Production cutover is described in [the migration guide](../../docs/better-auth-migration.md). Back up production first, and use a maintenance window for migrations that are destructive or incompatible with the previous application version.

## Configuration

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Required explicit development, test, or production mode |
| `BETTER_AUTH_SECRET` | At least 32 random characters, identical on all replicas; production rejects development and CHANGE_ME defaults |
| `BETTER_AUTH_URL` | Exact public browser origin, HTTPS in production; auth mounts at `/api/auth` |
| `FRONTEND_URL` | Exact frontend origin, HTTPS in production |
| `VOD_BASE_URL` | Public origin serving this deployment's `/vod` (no trailing `/vod`); defaults to `http://localhost:3002` in development and to `FRONTEND_URL` otherwise. Playback tokens are added only to `contentUrl` values on this origin; externally managed URLs are returned unchanged unless matched by `EXTERNAL_VOD_SIGNING_RULES`. k8s key `vod-base-url` |
| `EXTERNAL_VOD_SIGNING_RULES` | Optional JSON array of signing rules for external VOD origins (`origin`, `pathPrefix` with optional single-segment `*`, `scheme` defaulting to `nginx-secure-link`, `secret`, optional `ttlSeconds` defaulting to `21600`). In production, origins must use `https://` and secrets must be at least 32 characters (not `CHANGE_ME*`). k8s Secret `backend-secrets` key `external-vod-signing-rules` |
| `AUTH_TRUSTED_PROXY_CIDRS` | Required in production: comma-separated explicit frontend/ingress proxy IPs or CIDRs; no wildcard or /0; see cutover guide |
| `AUTH_TRUSTED_ORIGINS` | Optional comma-separated exact additional browser origins; wildcard origins are rejected |
| `CORS_ORIGIN` | Optional exact CORS origins; included in mutation/Better Auth trusted origins |
| `PASSWORD_AUTH_ENABLED` | Defaults true; false disables email/password authentication |
| `SIGNUP_ENABLED` | Defaults false; governs password signup |
| `SIGNUP_CODE` | Optional additional shared registration code, checked server-side |
| `MAX_UPLOAD_BYTES` | Maximum upload size in bytes (default 5 GiB, the S3 single-PUT limit; uploads are one presigned PUT). Bound into the presigned PUT URL and re-checked when an upload completes; k8s key `max-upload-bytes` |
| `PUBLIC_ENDPOINTS` | Optional comma-separated application API path prefixes; visibility/ownership guards still apply |
| `CALLBACK_SECRET`, `VOD_INTERNAL_SECRET` | Independent machine authentication secrets; not browser credentials |

Email/password signup requires name, a valid email address and an 8–128 character password. Email delivery/verification and password recovery are not configured by this migration; an email address is not proof of ownership. Automatic same-email OAuth account linking is disabled. Profile names and avatars are application-owned; Better Auth names are account authentication metadata. Profiles are created explicitly after login.

## Accounts and profiles

Each `AuthUser` owns human profiles and the server role. A first login with no profiles requires creating one. The first profile becomes the default and there is no count limit. In `/api/v4/users/profiles`, GET lists profiles with `isDefault`, POST adds one, PUT `/:id/default` changes the default and DELETE `/:id` removes an empty profile. Removing the default requires another owned profile in the `replacementId` query parameter. The last profile and profiles owning content cannot be removed.

The browser selects a profile per tab. Protected content requests require `X-Profile-Id` (409 if missing, 403 for invalid ownership). Anonymous public reads remain available. Selection and account endpoints work without a profile. `GET /api/v4/accounts/me` reports the real server role. Administrators must send `X-Admin-Mode: true` for elevated access, including managing accounts and using `X-Account-Id` to delegate to another account. Otherwise ordinary profile visibility and ownership apply. The administrator account endpoint can still create credentialless accounts and their first profile together.

For an upgrade from `20261108000000_unify_accounts_and_profiles`, pause writes, stop old replicas, back up MySQL and apply `pnpm -F @video-host/backend exec prisma migrate deploy`. Check that each populated account has a default before deploying the new clients and restoring traffic. Existing profiles remain HUMAN and the first by creation time then ID becomes the default. Empty accounts stay in onboarding. The migration maps the old default `User.authUserId` relation and `AuthProfile` memberships to `User.accountId`; any unlinked legacy profile becomes a credentialless `AuthUser` with id `legacy-profile-<profileId>`, and the old default profile role is copied to the account. Restore the backup with the previous application if migration fails.

The system administration directory at `/admin/accounts` uses `GET /api/v4/accounts` with optional `q`, `page` (default 1) and `limit` (default 20, maximum 200). Search matches account IDs and names as well as profile names and usernames. The response's `data` is now an object containing `items`, `totalCount`, `page` and `limit`. Each item includes `id`, `name`, `role`, `createdAt` and `profileCount`. Clients that previously read a raw account array must page through these summaries and request `GET /api/v4/accounts/:id` for a single account's profile list. Both directory operations require an administrator session and `X-Admin-Mode: true`.

## Bot management and API access

Administrators use `/admin/bots` to create bots and assign or remove managers. Managers use the personal dashboard to manage credentials. Both use `/api/v4/bots` with a browser session. A BOT has no owning account and can have zero managers. Managers can list and revoke credentials and issue new ones, which lets them act as the bot within granted scopes. Their personal profiles gain no implicit viewing rights. Removing a manager invalidates credentials they issued for that bot. Deleting an account removes all credentials it issued. Previously delivered data and signed playback URLs may remain usable until playback expiry.

POST `/api/v4/bots/:botId/credentials` with a name, `kind` (API_KEY or OIDC), a future ISO UTC `expiresAt`, and a nonempty `scopes` array. Copy the API key from this response once and keep it in secret storage. Only its SHA-256 digest is stored. Revoke with DELETE `/api/v4/bots/:botId/credentials/:id`. Send the key or workload token over HTTPS as `Authorization: Bearer <token>`, without cookies, selection headers or admin mode. Grants are limited by bot ownership and sharing.

- `movie:read` permits GET /api/v4/movies and GET /api/v4/movies/:id.
- `movie:upload` permits POST /api/v4/upload/init, /api/v4/upload/:movieId/url and /api/v4/upload/:movieId/complete. Use the returned signed PUT URL with `If-None-Match: *` and the declared byte length. Echo the latest returned `key` in `X-Upload-Key` on completion.
- `movie:update` permits PATCH /api/v4/movies/:id and returns 204.

Bot uploads require an S3 service that verifies signed conditional PUTs and rejects an overwrite with HTTP 412. Verify this before enabling bots. The URL expires within five minutes, capped by credential and token expiry. Revocation blocks further API calls but a previously issued URL can still create the staging object while the key is absent until URL expiry. Configure lifecycle cleanup for abandoned temporary files with enough retention for queued work.

After a timeout or server error retry completion with the same key within 24 hours of the transition to PROCESSING. A retry repairs a missing queue submission. Redis atomically queues and records each movie/key pair for 48 hours. Preserve queue data and markers with persistence and a no-eviction policy. Beyond the retry window inspect the queue, processing claims and worker outcomes before manual recovery.

For workload OIDC set all three backend values or leave all empty to disable. Set `BOT_OIDC_ISSUER_URL` to the exact trusted HTTPS issuer, `BOT_OIDC_JWKS_URL` to its HTTPS public key set and `BOT_OIDC_AUDIENCE` to a dedicated audience distinct from the login client ID. Configure the corresponding lowercase hyphenated keys in the production overlay. Register the exact case-sensitive `subject` when issuing the credential. Revoke a previous registration before reusing that identity. Use RS256 or ES256 signed tokens with a single string audience and a lifetime of at most 600 seconds including mandatory iat and exp claims. Mint a fresh token after registration. The iat second must be strictly later than the credential creation second, including after re-registering the same subject.

## Schema and search behavior

Deleting a movie cascades to its variants, viewer rows, and playlist entries; deleting a playlist cascades to its entries. Movie, series, and playlist ownership relations explicitly restrict deleting a user while owned content remains. Move or delete owned content before deleting its user. Before applying the variant uniqueness migration to an existing database, check for duplicate `(movieId, variantId)` groups and resolve any intentionally distinct rows:

```sql
SELECT `movieId`, `variantId`, COUNT(*) AS `count`
FROM `MovieVariant`
GROUP BY `movieId`, `variantId`
HAVING COUNT(*) > 1;
```

List search uses substring matching so it works on both MySQL and TiDB. The client generator provider is explicitly `prisma-client-js` while the Prisma CLI and client are pinned to the same Prisma 6 release; keep the provider explicit when changing Prisma versions.

CI applies migrations to a disposable MySQL 8 database and checks that the migration history matches `schema.prisma` by replaying migrations into a disposable shadow database. Run `pnpm -F @video-host/backend exec prisma migrate deploy` and `pnpm -F @video-host/backend prisma:schema-check` locally with `DATABASE_URL` and `SHADOW_DATABASE_URL` pointed at disposable databases.

## OpenID Connect

Set `OIDC_ENABLED=true`, `OIDC_ISSUER_URL`, and `OIDC_CLIENT_ID`; set `OIDC_CLIENT_SECRET` for confidential clients. `OIDC_SCOPE` defaults to `openid profile email` and must include openid/email. The provider must return a valid email and publish usable issuer/JWKS metadata; ID tokens are verified and authorization code flow uses state, PKCE and nonce. Tokens must include finite numeric exp/iat, expire in the future and after iat; issued-at time may be at most 60 seconds ahead to allow small clock skew.

`OIDC_DISPLAY_NAME` controls the button label. `OIDC_AUTO_PROVISION=true` (default) allows first-time SSO users independently of password signup; set false to close that route. Setting `PASSWORD_AUTH_ENABLED=false` enables SSO-only mode. At least one method must be enabled.

The provider identifier derives from a hash of the configured issuer. Fetch `/api/v4/auth/config` and use its `ssoProviderId` to register the exact provider redirect URI:

    <BETTER_AUTH_URL>/api/auth/callback/<ssoProviderId>

Changing issuer changes the provider identity; do not repoint an existing identity mapping. `OIDC_REDIRECT_URI` is obsolete. `OIDC_ALLOW_HTTP=true` is permitted only in development, for a local test provider.

Explicit linking requires an existing authenticated session and verifies the initiating account again at callback completion. Signing out or switching accounts before callback rejects the link. The same-email implicit linking path and direct browser-supplied ID-token sign-in/link paths are blocked.

## Security boundaries

Application POST/PUT/PATCH/DELETE routes require an exact trusted Origin in addition to a valid cookie session. Except for scoped bot requests, non-browser clients must send the configured trusted Origin and a cookie; legacy JWT bearer access has been removed. Better Auth validates its own routes. FFmpeg callbacks and VOD mappings bypass browser auth only because their routes still require independent secrets. VOD playback URLs returned by the API carry a short-lived HMAC token (`/vod/<token>/<s3Key>/master.m3u8`, bound to that key and signed with `VOD_INTERNAL_SECRET`, valid for 6–7 hours); the mapping endpoint rejects requests without a valid token, so knowing an `s3Key` is not enough to stream a PRIVATE or LIMITED movie. Tokens are added only to playback and thumbnail URLs whose origin matches `VOD_BASE_URL` (and whose path starts with `/vod/`); stored `contentUrl` and `thumbnailUrl` rows pointing at an external CDN are returned unchanged unless matched by `EXTERNAL_VOD_SIGNING_RULES`, which inserts directory-scoped `nginx-secure-link` tokens right after the configured `pathPrefix` (e.g. `<origin><prefix><hash>/<exp>/<dir>/<file>`). Keep movies with different visibility permissions in separate directories on external CDNs so a directory token cannot grant access across movies. `VOD_ALLOW_UNSIGNED` applies only to the internal VOD mapping endpoint and does not affect external CDN verification; roll out signing-capable backend replicas before enforcing signature checks on an external CDN, and keep rollback replicas able to issue tokens (or retain an access-controlled fallback on the CDN). Existing stored `contentUrl` values need no migration: the token is added when the API serves them. Tokens are issued only in responses that already passed the visibility checks. `VOD_INTERNAL_SECRET` must be at least 32 random characters in production (it keys the HMAC and tokens appear in public URLs). Cached nginx mappings/manifests expire after 60 s, which bounds how long a cached response can outlive its token. Rolling out this change: old pods hand out unsigned URLs and do not understand tokenized ones, so briefly set `VOD_ALLOW_UNSIGNED=true` (k8s config key `vod-allow-unsigned`) while old and new pods coexist, then remove it.

Auth sessions are stored in MySQL, cookie caching is disabled, and logout revokes the database session. Browser JavaScript cannot read the session cookie. Rate-limit data is shared in the database across replicas. See the migration guide for proxy/IP trust and deployment verification requirements. Never expose database/storage credentials through VITE_ variables.

## Checks

    pnpm -F @video-host/backend test
    pnpm -F @video-host/backend build
    pnpm -F @video-host/frontend test
    pnpm lint
    pnpm typecheck
    pnpm build

Deterministic handler/unit tests are not a substitute for real MySQL, external IdP, or production ingress tests. The migration guide lists the required deployment checks.

## Middleware order

Authentication runs before `trimTrailingSlash`, deliberately: anonymous requests for a trailing-slash variant of a protected path get 401 rather than a redirect, so the redirect cannot be used to discover which routes exist. Only the exact `/api/v4/auth/config/` alias is public.
