# Unify page headings, recovery actions and dashboard navigation

## Purpose / Big Picture

Users should recognize their location and next action on a missing page, in their library and throughout management. Preserve movie and series viewing pages. The owner approved the proposed six stages and excluded those viewing pages.

## Context and Orientation

Paths below are relative to app/frontend/src. The TanStack root supplies fallback pages outside App. App contains the global rail and persistent player. DashboardLayout adds a second rail. global.css holds theme variables and the dashboard frame. dashboard.css duplicates management styles. Use the existing monochrome palette, 24px bold page headings, 16/24px gutters, existing Button and Lucide icons.

## Plan of Work and Task Waves

Wave 1 runs all three impl tasks in parallel with fixed interfaces. Validation for each is required with kind static, owner worker, detail run scoped Biome on touched files. Each also requires the shared validation below.

### Task_1

type impl, depends_on [], owns components/ui/page.tsx, routes/__root.tsx, routes/_app.history.tsx, routes/_app.users.* and app/frontend/tests/Page.test.tsx.

- Provide PageHeader(title, action?) and PageState(title, description?, action?, icon?, alert?) as ReactNode props except boolean alert. State is centered with optional decorative icon node.
- Center standalone 404 with a home action, preserve loading and alert semantics. Apply embedded states to history and missing user. Test semantics.

### Task_2

type impl, depends_on [], owns components/App/App.tsx, components/Dashboard/{DashboardLayout,DashboardLoading,AccountSwitcher,BotManager,PaginationControls}.tsx, styles/global.css, routes/_app.dashboard.{index,invitations}.tsx.

- Keep a single management navigation with profile, return, active and admin controls and responsive adaptation. Preserve the player tree and global header.
- Align home, invitations, Bot and pagination with shared headings and controls.

### Task_3

type impl, depends_on [], owns styles/dashboard.css, routes/_app.dashboard.{videos*,series*,playlists*,admin*}.tsx and components/Dashboard/{MovieManager,ViewerManager,ProfileVisibilityEditor}.tsx.

- Consolidate management list and form styling, headings, actions, empty and failure states. Keep destructive actions clearly distinct and confirmed.
- Keep long names, inputs, thumbnails and controls usable at narrow widths without changing data flows.

### Wave 2 · Task_4

type impl, depends_on [Task_2, Task_3], owns components/Dashboard/{DashboardLayout,AccountSwitcher,ProfileVisibilityEditor}.tsx, routes/_app.dashboard.profiles.tsx, generated routeTree.gen.ts and app/frontend/tests/AccountSwitcher.test.tsx.

- The owner supplied a screenshot and requested moving profile creation and editing out of the rail. Use a dedicated /dashboard/profiles page with current identity, existing visibility editor and profile actions, plus a labeled creation form.
- Use existing shared header switching and admin mode. Keep only the distinct admin target account selector in the rail. Preserve standalone onboarding, selection locking, confirmation and API semantics. Avoid duplicate form controls.
- Required worker validation, kind static and unit, scoped Biome and AccountSwitcher tests. Shared integration checks apply. Required reviewer visual, verify sidebar navigation to profile management, long names and creation controls at 390 and 1280px.

## Interfaces and Dependencies

Compatibility stance preserve. Keep URLs, session callbacks, upload behavior, player lifecycle and API contracts. Use named exports from @/components/ui/page. Keep dashboard frame selectors in global.css and page content styling in dashboard.css.

## Concrete Steps and Validation and Acceptance

From repo root run rtk pnpm install --frozen-lockfile. Required for all tasks, kind integration, owner orchestrator, run rtk pnpm -F @video-host/backend build and backend tests then rtk pnpm -F @video-host/frontend with lint, format:check, typecheck, build and test. Required for all tasks, kind visual, owner reviewer, use Playwright Chromium on loopback with disposable API fixtures and screenshots under /private/tmp/video-host-design. Open an unknown URL and return home, check management navigation, list and form with long data and empty or error state. Inspect 390, 768 and 1280px across light and dark, ensure readable headings, visible actions and no clipped content. Check player continuity via existing component tests and tree review.

## Idempotence and Recovery

Repeat checks after changes. Use only disposable browser state and stop local servers afterwards. Revert individual affected files via reviewed diffs if needed.

## Decision Log

2026-12-28. The original design was independently reviewed and accepted. Exclusion applies to viewing routes, management stays in scope. Keep existing authentication cards and browsing grids.

The owner identified duplicate profile controls. Both MobileHeader and DesktopHeader render AuthButton with the same identity controls. Use these and verify a profile change from the menu. The existing users/me PATCH allows display name and visibility edits.

## Progress Log

- [x] Compared existing patterns and obtained design approval.
- [x] Wave 1 integrated Task_1 (5 files), Task_2 (8) and Task_3 (14). Scoped Biome checks and targeted tests passed. Description wrapping adjusted for narrow screens.
- [x] Wave 1 passed frontend checks and reviewer approval at 390, 768 and 1280px.
- [x] Integrated Task_4 with the visibility test label update. Verified that the only generated route addition is /dashboard/profiles. Focused checks passed (26 tests), including the shared header and onboarding.
- [x] Final profile review approved. Lint, formatting, typecheck, 8 Node and 98 Vitest tests, production build and whitespace checks passed.

## Surprises & Discoveries

The management rail switches at 640px while the global rail uses pointer type.

## Artifacts and Notes

See validation above for local evidence location.

## Outcomes & Retrospective

Shared headings, fallback states, management navigation, responsive lists and editors shipped in the worktree. The reviewer verified profile switching, editing and creation with disposable data at 390 and 1280px. The generated route maps only the new management page. No movie or series viewing route changed.

Backend declarations built. The backend test run had 276 passes, two skips and one client IP test that could not bind its secondary loopback address. This unrelated socket check is waived for the frontend changes. No backend code changed.
