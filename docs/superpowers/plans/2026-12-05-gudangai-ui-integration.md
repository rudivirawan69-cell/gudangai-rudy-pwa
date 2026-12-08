# GudangAI UI Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the four requested UI improvements into the existing production PWA through isolated, tested React changes.

**Architecture:** Reuse the existing React application shell, page IDs, Supabase auth functions, warehouse selector, and Cloudflare Worker deployment. Separate Back-Guard/Login from curved navigation, then validate the existing 3D warehouse selector and deploy only after all checks pass.

**Tech Stack:** React 19, Vite 8, Vitest, Node test runner, Playwright smoke tests, Cloudflare Workers.

**Spec:** `docs/superpowers/specs/2026-12-05-gudangai-ui-integration-design.md`

## Global Constraints

- Production domain remains `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/`.
- Preserve `gudangai_active_warehouse_v1` and current front/back warehouse isolation.
- Preserve `useAuth`, Supabase Auth, current session handling, password reset, and current publishable-key configuration.
- Preserve all current page IDs and page components.
- Do not change Worker, Wrangler, Apps Script, Supabase schema, spreadsheet contracts, transaction writes, PO logic, or offline queue.
- Do not deploy standalone HTML or add Three.js as a duplicate dependency.
- Theme identity contract (approved 2026-12-08): `soft_light` = Peach & Teal, `deep_ocean` = Navy Blue & White, and `graphite_titanium` = Black & Gold (accent `#D6A64C`). This supersedes the earlier Graphite accent contract `#91b9ad`.

## Review Focus

- Repeated Android Back presses while switching among multiple tabs must not create a history loop.
- Canceling the exit dialog must leave the app usable; confirming must disarm the guard before browser navigation.
- Opening/closing the curved menu by tap, drag, swipe, Escape, and destination selection must not select the wrong page.
- Login reset timers must not update an unmounted component; auth failure and missing configuration must remain visible.
- WebGL failure, reduced-motion preference, low-memory devices, and touch-only devices must retain a usable warehouse selector.

---

### Task 1: Back-Guard confirmation

**Files:**
- Modify: `src/utils/backExitGuard.js`
- Modify: `src/App.jsx`
- Modify: `scripts/test-back-exit-guard.mjs`
- Modify: `package.json`

**Interfaces:**
- `installBackExitGuard({ windowRef, onNavigateBack, onExitPrompt })` installs one popstate handler and returns cleanup.
- Root prompt receives `{ confirmExit }`; invoking `confirmExit` removes the guard before calling browser history back.
- Screen-level navigation retains priority over exit confirmation.

- [ ] Add tests proving root back opens a confirmation callback, cancel does not navigate away, explicit confirmation disarms the guard and calls history back, and screen-level back wins.
- [ ] Run `node --test scripts/test-back-exit-guard.mjs`; verify new confirmation assertions fail before implementation.
- [ ] Implement the one-shot confirmation callback in `backExitGuard.js`.
- [ ] Replace the double-back toast in `App.jsx` with an accessible dialog containing “Tetap di aplikasi” and “Ya, Keluar”.
- [ ] Run `node --test scripts/test-back-exit-guard.mjs` and the full CI application regression suite.

### Task 2: Login Supabase light card

**Files:**
- Modify: `src/pages/LoginPage.jsx`
- Create/retain: `src/pages/login-page.css`
- Test: add a focused LoginPage regression test under `src/pages`.

**Interfaces:**
- Login continues to call `useAuth().login(email, password)`.
- Password reset continues through `getSupabaseClient().auth.resetPasswordForEmail`.
- Configuration continues through `isSupabaseConfigured()`; no credential is hardcoded in the page.

- [ ] Add tests for successful login delegation, visible auth errors, password visibility, and reset request/cooldown.
- [ ] Run the focused LoginPage tests and verify expected failures before implementation changes.
- [ ] Keep the light card UI while preserving existing auth API calls and cleanup of reset timers.
- [ ] Run focused tests, full application tests, lint, build, and responsive login smoke tests.

### Task 3: Curved nine-tab navigation

**Files:**
- Create: `src/components/CurvedMenu.jsx`
- Create: `src/components/curved-menu.css`
- Modify: `src/App.jsx`
- Modify: `src/styles.css` only if the project’s existing style entry requires it.
- Create: focused component tests under `src/components`.

**Interfaces:**
- Component receives `activeId`, `pendingCount`, `unreadNotifications`, and `onNavigate(id)`.
- It exposes the exact IDs already routed by `AppShell`: `dashboard`, `stok`, `input`, `po`, `ai`, `riwayat`, `sync`, `notifications`, `settings`.
- Existing page switch and data behavior remain unchanged.

- [ ] Add component tests for all nine labels/IDs, active state, badge state, keyboard close, and auto-close after selection.
- [ ] Run focused component tests and verify expected failures before implementation.
- [ ] Implement a draggable MENU launcher and curved, responsive nine-destination panel.
- [ ] Replace the old bottom nav and `MoreSheet`; preserve the current page switch and badge sources.
- [ ] Add history entries on tab changes and verify Back unwinds to Beranda without trapping navigation.
- [ ] Run component tests, application regression, lint, build, and Playwright smoke tests at 360px, 390px, 430px, tablet, and desktop widths in all three themes.

### Task 4: Warehouse selector validation

**Files:**
- Inspect: `src/warehouse/WarehouseSelector.jsx`
- Inspect: `src/warehouse/Warehouse3DScene.jsx`
- Inspect: `src/warehouse/warehouse-selector.css`
- Add or extend: targeted warehouse selector tests and Playwright smoke coverage.

**Interfaces:**
- Preserve `onSelect('front' | 'back')`.
- Preserve `gudangai_active_warehouse_v1`.
- Keep Three.js CDN loading and SVG fallback; do not add a duplicate dependency.

- [ ] Test that both choices are present, use the correct labels, and invoke the existing selection callback.
- [ ] Test reduced-motion/WebGL fallback and verify no uncaught CDN failure blocks selection.
- [ ] Verify 3D interaction on pointer and touch input, with the scene cleaned up on unmount.
- [ ] Run targeted tests and the complete PWA browser smoke suite.

### Task 5: Production integration and verification

**Files:**
- No backend or deployment configuration changes unless a failing check proves a specific required correction.
- PR descriptions and deployment evidence.

- [ ] Review the complete diffs and confirm only approved UI files changed.
- [ ] Require all CI checks and browser smoke tests to pass on the final commits.
- [ ] Merge the isolated PRs in dependency order.
- [ ] Verify canonical Cloudflare deployment, app shell/assets, Worker health, Agent health, Supabase Auth, and CORS.
- [ ] Record commit SHAs, workflow run IDs, production URL, and any deferred limitations.
