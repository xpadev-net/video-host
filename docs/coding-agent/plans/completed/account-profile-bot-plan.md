# Plan: Separate profile activity from account and bot management

- status: done
- generated: 2026-12-20
- last_updated: 2026-12-20
- work_type: code

## Goal

A person signs in once, starts with their default profile and can post or view as different profiles in separate tabs. Automation posts as its own bot, even without a human account. Maintain this living plan under .agent/PLANS.md.

## Definition of Done

The profile and bot flows below pass on desktop and mobile. Open a draft PR against master, self-review the complete diff, resolve findings, repeat independent review and CI on the final revision, then mark ready and merge with no outstanding findings. Confirm the merged revision with gh.

## Planner-added requirements

- Preserve data from 5858068 including credentialless accounts, choose the earliest profile by creation time then ID, allow zero only during onboarding and select defaults in the client. The current schema records no default or reliable bot marker and the API requires explicit selection.
- Keep existing admin delegation behind a visible admin mode, isolate both IDs and mode per login and tab, clear stale private state including history and playback and never replay failed writes. Shared state or implicit privilege defeats profile isolation.
- Reject deletion with owned content, serialize changes and clean dependent grants and invitations. Otherwise removing a profile can lose media or leave invalid selection and sharing records.
- Limit bot creation and manager assignment to server admins, disallow bot invitation recipients, revoke a removed manager's issued credentials including on account deletion and explain issuance powers. Bots lack an invitation inbox and removing access must also end delegated machine access.
- Use scoped movie read, upload and update permissions, unique trusted workload identities, verified short-lived tokens, one-time key display, digest storage and rejection of mixed identities. These constrain machine authority and avoid reusing browser credentials.
- Test both migration paths and identity transitions with local fixtures, document rollout and recovery, verify CI and independent review. The change crosses persisted ownership, two authentication methods and a browser client.

## Scope / Non-goals

Scope covers existing content, sharing, authentication, management UI and operational instructions. No new social features, shared human profiles, bulk content transfer, production deployment or repair of databases predating the account unification migration.

## Design

Keep AuthUser as account and User as profile. Only HUMAN profiles have a required owner. BOT profiles have no owner and zero or more managing accounts. Human and machine requests share content checks. Managers may issue credentials and therefore act via them, but gain no automatic viewing or posting permission. Server admins retain explicit management access.

An account without login credentials can already own human profiles. Treating those accounts as bots would misclassify them. Resolving a missing profile server-side would change the documented 409 and risk attributing a write to the wrong author. The independent reader supported client selection and requested clarity on manager removal, addressed by issuer-linked revocation.

## Compatibility stance

- stance: migrate
- surface: MySQL, typed v4 API, browser selection and admin privileges
- justification: app/backend/README.md (Accounts and profiles), app/backend/prisma/schema.prisma and app/frontend/src/lib/client.ts at 5858068 define the persisted relationships and consuming client. Preserve IDs, sessions, content, viewer grants, invitations, account-only recovery, anonymous public reads and existing 403/409 responses. Migrate the client with the API. Ordinary admin reads lose implicit privilege. Ignore old shared tab selections. Keep legacy unscoped history out of profile views because app/frontend/src/atoms/WatchedHistory.ts lacks a reliable owner.

## Context (workspace)

Use origin/master 5858068, which supersedes the older working tree. In app/backend/src/middleware/auth.ts the account role currently flows into the active user. app/backend/src/routes/api/v4/invitations.ts resolves invitees through their owning accounts. app/frontend/src/components/ProfileSelectionGate.tsx handles empty and stale selection. Design record consulted: none.

## Assumptions

- A1: Populated migration tests start after unification. Source: app/backend/prisma/migrations/20261108000000_unify_accounts_and_profiles/migration.sql:1-2.
- A2: No current default. Source: app/backend/README.md:39-49.
- Hypothesis: None.

## Tasks

### Task_1: Migrate identities

- type: impl
- owns:
  - app/backend/prisma/schema.prisma
  - app/backend/prisma/migrations/*account_profile_bot*/migration.sql
  - app/backend/src/@types/*
  - app/backend/src/lib/filter.ts
  - app/backend/src/routes/api/v4/{accounts,invitations}.ts
  - app/backend/src/routes/api/v4/users/*.ts
  - app/backend/src/utils/inputSchemas.ts
  - app/backend/src/__tests__/*.test.ts
- depends_on: []
- description: |
  Add profile kind, nullable owner, AuthUser.defaultProfileId, bot managers and credentials with issuer, scopes, expiry and revocation. Extend /users/profiles for changing defaults and deletion.
- acceptance:
  - Backfill existing humans deterministically. Preserve ownership, invitations and grants. Reject account invitations to bots.
  - First creation sets the default atomically including admin creation. Remove the 11-profile cap. Allow only an owned human default.
  - Reject final or content-owning profile deletion. Require a replacement for default deletion and remove obsolete sharing references. Account deletion preserves bots and revokes keys and OIDC registrations issued by the departed account.
- validation:
  - kind: command
    required: true
    owner: worker
    detail: "Test first-create and delete races, foreign IDs, 12 profiles and deletion with content. On disposable MySQL run the migration checks below for empty and populated databases."

### Task_2: Authorize profile and machine activity

- type: impl
- owns:
  - app/backend/src/{middleware,@types,lib,utils}/**
  - app/backend/src/routes/api/v4/**
  - app/backend/src/__tests__/**
  - app/backend/src/env.ts
  - app/backend/package.json
  - pnpm-lock.yaml
  - app/backend/.env.example
  - k8s/base/backend/deployment.yaml
  - k8s/base/config/backend-config.sample.yaml
  - k8s/overlays/prod/kustomization.yaml
  - app/backend/README.md
  - docs/better-auth-migration.md
- depends_on: [Task_1]
- description: |
  Separate ordinary profile access from explicit server administration. Add /api/v4/bots and machine authentication for the movie API. Wire optional bot issuer, audience and key settings into the backend Deployment, sample config and production generator. Document configuration, migration and credential usage.
- acceptance:
  - Require authenticated ADMIN for privileged mode and delegated X-Account-Id. Keep account management separate. Ordinary reads and writes enforce the selected profile across listings, details, search, playback issuance, sharing and uploads.
  - Only server admins create bots and assign managers. Admins and assigned accounts manage multiple scoped expiring credentials. Revoke credentials issued by removed managers. Prevent browser selection of bots.
  - Accept API keys stored as digests and signed OIDC workload tokens with operator-configured issuer, keys and dedicated audience, exact unique subject mapping, signature and lifetime checks. Reject expired, revoked, ambiguous or mixed credentials. Never expose secrets after issuance.
  - Allow machine operations only within both profile rights and explicit movie:read, movie:upload (including creation and all upload phases) and movie:update scopes. Preserve browser Origin checks, callback and VOD authentication.
- validation:
  - kind: command
    required: true
    owner: worker
    detail: "Run rtk pnpm -F @video-host/backend test and rtk pnpm -F @video-host/backend build. Cover signed local OIDC fixtures, invalid claims, key lifecycle, scope denial, membership removal, browser and admin isolation, upload authorship and sharing. Render rtk kubectl kustomize k8s/overlays/prod and verify backend values and references."

### Task_3: Integrate profile switching

- type: impl
- owns:
  - app/frontend/src/atoms/**
  - app/frontend/src/lib/**
  - app/frontend/src/hooks/**
  - app/frontend/src/components/{App,Dashboard,Player,Thumbnail,UserPicker}/**
  - app/frontend/src/components/ProfileSelectionGate.tsx
  - app/frontend/src/routes/{auth.callback,_app*}.tsx
  - app/frontend/src/styles/dashboard.css
  - app/frontend/tests/**
- depends_on: [Task_2]
- description: |
  Update AccountSwitcher, ProfileSelectionGate and typed client to use login-scoped tab storage and profile management.
- acceptance:
  - Create when empty, select the default on fresh entry, allow switching, default changes and guarded deletion. Stale selections recover via the picker without replay. Clearly show active author and privileged mode.
  - Separate private caches, history, stale responses and playback. Keep upload identity fixed. Preserve explicit administrator account selection and existing sharing UI.
- validation:
  - kind: command
    required: true
    owner: worker
    detail: "Run rtk pnpm -F @video-host/frontend test with selection, admin, stale response, upload and player regression cases."

### Task_4: Expose bot management

- type: impl
- owns:
  - app/frontend/src/components/Dashboard/**
  - app/frontend/src/routes/_app.dashboard.bots.tsx
  - app/frontend/src/routeTree.gen.ts
  - app/frontend/src/hooks/useBots.ts
  - app/frontend/src/styles/dashboard.css
  - app/frontend/tests/*Bot*
- depends_on: [Task_3]
- description: |
  Add a dedicated dashboard for bot managers and server administrators.
- acceptance:
  - Show only manageable bots and authorized actions, including admin creation and manager assignment or removal. Explain effective access and revocation.
  - Support key issuance with one-time display, OIDC registration, scopes, expiration, listing and revocation. Exclude bots from human selection.
- validation:
  - kind: command
    required: true
    owner: worker
    detail: "Run rtk pnpm -F @video-host/frontend test with permission and one-time display cases, then frontend lint, typecheck and build using the commands below."

### Task_5: Verify and deliver

- type: review
- owns: []
- depends_on: [Task_4]
- description: |
  Review integrated behavior, collect browser evidence and check the PR before merge.
- acceptance:
  - Reviewer approves the final change with desktop and mobile evidence.
  - Self-review and PR checks leave no unresolved findings.
- validation:
  - kind: e2e
    required: true
    owner: reviewer
    detail: "Run the E2E spec below and review authorization, migration, route inventory and player behavior."
  - kind: review
    required: true
    owner: orchestrator
    detail: "Run integrated checks, self-review the draft PR, address findings, verify final CI and merge only after approval."

## Task Waves

- Wave 1 (parallel): [Task_1]
- Wave 2 (parallel): [Task_2]
- Wave 3 (parallel): [Task_3]
- Wave 4 (parallel): [Task_4]
- Wave 5 (parallel): [Task_5]

## Concrete Steps and Validation

From the repository root, create codex/account-profile-bots from origin/master after approval. Use Node from .nvmrc and run rtk pnpm install --frozen-lockfile. Prepare local environment files from examples only where absent, use isolated disposable MySQL databases for DATABASE_URL and SHADOW_DATABASE_URL and run rtk docker compose up -d. Never use production secrets.

For Task_1 run rtk pnpm -F @video-host/backend prisma:generate, then rtk pnpm -F @video-host/backend exec prisma migrate deploy and rtk pnpm -F @video-host/backend prisma:schema-check. Repeat deploy against a second database initialized at 5858068 with empty, credentialless and multi-profile accounts, authored media, invitations and viewer grants. Compare IDs, counts, defaults and grants before and after. Expect no drift or data loss. Run rtk pnpm -F @video-host/backend test for the profile cases.

After backend build, run rtk pnpm -F @video-host/frontend lint, rtk pnpm -F @video-host/frontend format:check and rtk pnpm -F @video-host/frontend typecheck. In a disposable checkout with the integrated revision use rtk cp app/frontend/docker/.env.placeholder app/frontend/.env before rtk pnpm -F @video-host/frontend build and rtk pnpm -F @video-host/frontend test:all. Run rtk pnpm lint, rtk pnpm typecheck and rtk pnpm build. Expect zero failures.

## E2E / Visual Validation Spec

- provider: playwright-cli
- artifact_root: .playwright-cli/
- base_url: http://localhost:3000
- app_start_command: rtk pnpm dev:backend and rtk proxy env DEV_SERVER_HOST=localhost rtk pnpm dev:frontend in separate terminals
- readiness_check: login UI loads and backend /readyz returns 200 on port 3001
- flows: Sign in with an empty account, create A then B, change default and open a fresh tab. Share a limited movie only with A. Confirm B cannot see it, tabs remain independent, switching stops private playback, upload stays with the starting profile, stale selection recovers and final deletion fails. Check normal and explicit admin views. Create an unowned bot, assign a manager, issue and revoke a key, register OIDC and verify removal ends management access.
- viewports: desktop 1440x900 and mobile 390x844
- evidence_requirements: Reviewer records screenshots without credentials, assertions per flow, console errors and failed requests, including expected denials.
- known_flakiness: Wait for profile refresh and player readiness before checking switched state.

## Rollback / Safety

Test locally. Before deployment back up MySQL and pause writes. On migration failure restore the snapshot with its matching application revision before retrying. Do not rewrite historical migrations or force push.

## Progress

- [x] 2026-12-20 08:50 UTC Reconciled upstream changes and independent design reading.
- [x] 2026-12-20 09:14 UTC Implementation and frontend menu follow-up.
- [x] 2026-12-20 09:20 UTC Integrated validation and independent PR review. Delivery is gated by GitHub checks on the merge revision.

## Surprises & Discoveries

Upstream #188 removed the previous default and system classification. Existing profiles cannot be classified by email.

## Progress Log

- 2026-12-20 08:50 UTC Draft based on 5858068. No implementation yet.
- Wave 1 (2026-12-20 09:00 UTC) Task_1 done. Schema, migration, profile, account and invitation routes plus tests. Fresh and populated MySQL 8.4 upgrades, drift, typecheck, 218 tests and live 12-create race passed. Local alternate loopback unavailable for the unrelated socket test, require Linux CI. Proceed with authorization.

- Wave 2 (2026-12-20 09:05 UTC) Task_2 done. API, bot credentials, deployment and operator documentation, including required root environment template parity. Backend build, lint, format, Kustomize and 252 tests passed with the same socket waiver. Local S3 upload, edit, private access denial and removal passed. Proceed to UI.
- Wave 3 (2026-12-20 09:10 UTC) Task_3 done. Frontend identity, switcher, admin controls, storage, player and tests. 8 Node and 82 Vitest tests, lint, format, typecheck and build passed. Proceed to bot management.
- Wave 4 (2026-12-20 09:13 UTC) Task_4 done. Dashboard bot manager, generated route and tests. 92 tests, lint, format, typecheck and build passed. Verify the updated account menu with the combined build.
- Task_3 follow-up completed. Header account menu, mobile layout, selection and upload lock tests. 94 frontend tests and build passed. Reviewer checks started.
- Task_2 review correction babf823 scopes outgoing sharing to the selected profile, filters bot invitation recipients and keeps the account inbox. Ten focused tests passed and the backend reviewer approved the delta. Full local backend run: 256 passed, one alternate-loopback case deferred to Linux CI.
- Task_3 review correction 74f4904 keeps a single current dashboard link in the open menu. Five menu tests and frontend typecheck passed.
- Wave 5 (2026-12-20 09:20 UTC) Task_5 review approved on PR #199. Desktop 1440×900 and mobile 390×844 verified initial creation, default and stale selection, menu, admin mode, limited playback isolation, upload identity, bot management, key revocation and OIDC registration. Screenshots under .playwright-cli/review-*.png. Local workspace lint, typecheck, build and placeholder test:all passed (8 Node, 89 Vitest, 2 proxy and 4 runtime). Linux backend CI passed the previously unavailable socket case.
- PR follow-up 85676c1, 7e52601 and bc707c8 independently approved. One-time key dialogs verified at both sizes. History and draft recovery tests passed. Signed conditional PUT rejected a second write, stale completion failed and two completions produced one Redis job. Expiring credentials cap staging URL lifetime, but revocation cannot revoke an existing URL. Local backend 261 passed with the same single socket exception. Workspace checks and 106 frontend checks passed.

## Decision Log

- 2026-12-20 08:50 UTC Orchestrator chose explicit profile headers with initial client selection to avoid silent attribution. User approval pending. Record proposed: none.
- 2026-12-20 User approved the reviewed plan (“すすめて”).
- 2026-12-20 Task_3 presentation detail from user: show profile actions in a header account-icon dropdown. Keep the existing selection, admin and upload rules. Check the menu on desktop and mobile. In-scope fixes include narrow header layout and duplicate sibling keys seen in the mobile probe.
- 2026-12-20 Outgoing invitations are profile actions. Incoming invitations belong to an account until the recipient selects a profile. These were corrections within the approved sharing and navigation scope. Header audit retained quick switching and removed the redundant current-page shortcut.
- 2026-12-20 PR review follow-up within Tasks 2–4 covers revocation boundaries, upload retries, history initialization and transient refresh failures. Retain the browser upload contract and separate Bot credential authority from browser state.

## Outcomes & Retrospective

Profile and bot flows passed independent reviews. Bot authentication tests use signed local tokens and an emulated S3 endpoint for upload. No production deployment or live provider was exercised. GitHub PR #199 records the final CI and merge outcome.

## Notes

- Risks: High due to identity and persisted ownership. Full integration checks required.
- Edge cases: A manager can issue a credential that reads private content. Removing a manager cannot retract already delivered content or previously issued signed playback URLs.

Initial revision reconciles the requested behavior with the new upstream account model. Review revisions cover Kubernetes settings, browser host, history isolation and frontend formatting. The closing revision records review corrections and the final integration results.
