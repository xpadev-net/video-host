# Separate system administration from the personal dashboard

## Purpose / Big Picture

The owner approved a separate /admin area after seeing the all-account dropdown. Administrators should find an account without loading the whole server, manage its content with a visible identity and return to their original personal profile. Retain ordinary Bot manager access.

## Context and Orientation

Read README.md and both service guides. Hono serves /api/v4; frontend routes are TanStack Start in app/frontend/src. SelectedAccount atoms feed the shared Hono client. Today the admin toggle and delegated account persist across ordinary browsing and useAccounts fetches all accounts including profiles. Keep server role enforcement. Do not modify public movie or series pages.

## Interfaces and Dependencies

Compatibility stance migrate. Replace the unbounded GET /api/v4/accounts result used by useAccounts with optional q, page and limit and data {items:[{id,name,role,createdAt,profileCount}],totalCount,page,limit}. GET /accounts/:id returns data {id,name,role,createdAt,profiles:[{id,name,username}]}. Preserve /me and create/delete. The previous dashboard admin URL redirects. Normal session storage never restores an elevated identity. All paths below under app/frontend/src unless noted.

## Plan of Work and Task Waves

Wave 1 runs Task_1 and Task_2 in parallel. Wave 2 runs Task_3 and Task_4 in parallel. All tasks type impl, required worker validation kind static, run scoped Biome plus named tests where listed. All share required orchestrator validation kind integration below.

### Task_1

owns app/backend/src/routes/api/v4/accounts.ts, app/backend/src/__tests__/accounts.test.ts and app/backend/README.md, depends_on [].

- Search account ID, name and profile name/username before stable bounded pagination. Return count and summary. Only detail fetches target profiles.
- Test admin access, pagination bounds, projection and lookup in accounts.test.ts. Build backend declarations.

### Task_2

owns atoms/SelectedAccount.ts, lib/client.ts, routes/{admin,_app}.tsx, components/App/Header/Auth/AuthButton.tsx, components/Dashboard/{AccountSwitcher,DashboardLayout}.tsx, components/ProfileSelectionGate.tsx, routes/_app.dashboard.admin.accounts.tsx and app/frontend/tests/{AccountMenu,AccountSwitcher,profileStorage,ProfileSelectionGate,adminScope}.test.tsx. depends_on [].

- Replace the global toggle with an administrator entry link. Isolate /admin in its own root layout with server role check, navigation to accounts, bots and exit. Remove account dropdown and admin toggle from personal UI and onboarding. Keep upload locks.
- Keep ordinary profile storage separate. Initialize a transient admin identity only in the guarded area, reset on exit, handle reload and stale selections. Expose safe target changes to delegated pages. Test storage, personal menu and access boundaries.

### Task_3

owns hooks/useDashboard.ts, routes/admin.{index,accounts.index,accounts.$accountId.index,bots}.tsx, components/Admin/{AccountSearch,AccountList,AccountDetail}.tsx, components/Dashboard/BotManager.tsx and app/frontend/tests/{BotManager,AdminAccounts}.test.tsx. depends_on [Task_1,Task_2].

- Add accessible server search, pagination, detail, creation and confirmed deletion. Include distinct IDs and usable links to manage each target.
- Separate Bot administration and searchable manager assignment from personal credentials. Test selection and search.

### Task_4

owns routes/admin.accounts.$accountId.manage*.tsx, routes/_app.dashboard.{videos*,series*,playlists*,profiles,invitations}.tsx, components/Admin/{ManagedAccount,ManagedLink}.tsx, app/frontend/tests/ManagedAccount.test.tsx. depends_on [Task_1,Task_2].

- Reuse management components inside /admin/accounts/$accountId/manage with target header, profile choice and exit. Keep list, create, edit, invitations, upload and profile controls in scope. No target access before verifying membership.
- Clear stale target on departure or confirmed membership loss. Protect uploads and retain failed refresh recovery. Test target transitions.

## Concrete Steps and Validation and Acceptance

From repo root run rtk pnpm -F @video-host/backend build, lint, format:check, typecheck and test with a local test DATABASE_URL. Run frontend lint, format:check, typecheck, build and test. Check generated routeTree.gen.ts against route inventory as orchestrator. The unrelated secondary-loopback backend test failed previously on this host. Record any recurrence separately.

Required reviewer visual for Tasks 2-4 with Playwright Chromium, disposable API fixtures on loopback and artifacts under /private/tmp/video-host-admin. At 390 and 1280px check entry, ordinary denial, same-name account search and paging, detail and target selection, scoped content links, exit and personal identity restoration, Bot manager search. Check headers and navigation on reload. Verify upload protection via code and tests.

## Idempotence and Recovery

Use disposable data only, rerun checks after changes, stop servers. Keep changes separate from the preceding design work. Revert individual changes by reviewed diff if needed.

## Decision Log

The approved design separates routing, identity, API requests and navigation in the same app. No schema change. Use existing auth and permission checks. Do not trust browser storage to grant privileges.

## Progress Log

- [x] Compared options and received approval for separate administration.
- [x] Task_1 integrated with 18 route tests. Backend lint, formatting, typecheck and build succeeded. Full run passed 286 tests with two skips and the known 127.0.0.2 bind failure.
- [x] Task_2 verified again after interruption, 29 tests passed. Confirmed guard responses in Chromium for anonymous and ordinary users.
- [x] Task_3 integrated account search and assignment with 8 tests. Task_4 shares management routes and exports the existing creation form for accounts without a profile. Four scoped tests passed. Route tree adds the 17 admin routes and the previously approved personal profile route only.
- [x] Combined frontend lint and formatting (267 files), typecheck, production build and tests (8 Node and 109 Vitest) passed.
- [x] Independent review approved 390px and 1280px browser flows, role gating and scope transitions.
- [x] Follow-up Task_3 restored directory revalidation on deletion. Scoped tests passed, including the new regression. Repeated combined checks including build and all 118 frontend tests passed.
- [x] Final review approved the creation, cancel and delete flow. Reopened directory showed all 45 remaining fixture accounts.

## Surprises & Discoveries

The Bot assignment picker shared the previous account endpoint. It now waits for a nonempty search. The account directory retains search and paging across detail visits in the admin session cache.

An additional rapid create, cancel, delete and return check exposed stale SWR request deduplication. Clearing directory data without revalidation prevented a new request. The new regression fails before the correction and passes afterward. A browser trace confirmed a fresh GET after DELETE.

## Artifacts and Notes

See verification instructions above.

## Outcomes & Retrospective

Administration is separate from personal browsing. Directory and Bot manager search use paginated API results. Tests and review verified the managed profile scope on navigation, reload and exit. Browser scenarios used synthetic accounts and mocked API responses, without a live database or file upload. The unrelated client IP socket test is waived for this change because it fails on the same machine before and after the work.
