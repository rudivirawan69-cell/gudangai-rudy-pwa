# GudangAI PWA UI/UX Pro Max Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a consistent, accessible, responsive visual system across the GudangAI PWA without changing operational behavior.

**Architecture:** Audit the existing React page composition and CSS cascade first, then make small page-scoped changes that consume the existing three-theme semantic tokens. Keep all changes presentation-only; add regression tests before each implementation slice and verify the full app suite and responsive browser flows.

**Tech Stack:** React 19, Vite 8, CSS, Vitest, Testing Library, Playwright, Oxlint.

**Spec:** `docs/superpowers/specs/2026-12-29-gudangai-uiux-pro-max-design.md`

## Global Constraints

- Preserve existing authentication, routing, API contracts, Cloudflare Worker, Apps Script, database schemas, sync queue, and transaction behavior.
- **No HOLD or Mutasi UI/UX anywhere in the PWA:** no navigation entries, routes, pages, panels, cards, buttons, badges, explanatory copy, or visual treatment for HOLD/Mutasi. Preserve backend/data/queue safety mechanisms and existing transaction contracts; do not delete or rewrite those mechanisms as part of a presentation-only task.
- Preserve Gudang Depan–Gudang Belakang data, theme, storage-key, and transaction-context isolation.
- Preserve all three approved themes: Soft Light (Soft Clay), Deep Ocean (layered 3D depth), and Graphite Titanium (layered 3D depth with crisp contours).
- Do not change app header, authentication, API contracts, Worker, Code.gs, spreadsheet IDs, sync queue, or deployment workflows during this UI-only task.
- Validate 360px, 375px, 390px, 430px, 768px, 1024px, and 1440px viewports.
- Target WCAG 2.2 AA: 4.5:1 normal-text contrast, visible keyboard focus, labeled controls, and minimum 44px touch targets where practical.
- Avoid nested cards, decorative ghost-card shadows, low-contrast text, horizontal overflow, and unnecessary descriptions.
- Do not merge, deploy, roll back, or change production.

## Review Focus

- Warehouse switching must never display Front data as Back data; add/retain assertions that the visual refresh does not alter warehouse context.
- Long labels, translated/system-scaled text, and 200% zoom must not clip controls or force horizontal page scrolling.
- Loading, empty, error, offline, and sync-pending states must remain distinguishable without color alone.
- Keyboard focus must remain visible and unobscured by sticky navigation, drawers, and dialogs.
- The login flow and password-manager/paste behavior must remain intact while its visual shell changes.

---

### Task 1: Baseline inventory and design-system evidence

**Files:**
- Read: `AGENTS.md`, `package.json`, `src/css-theme-imports.css`, `.agents/skills/ui-ux-pro-max/SKILL.md`
- Read: `src/theme-tokens.css`, `src/uiux-design-system-2026.css`, `src/uiux-unified-3modes-2026.css`, `src/uiux-theme-authority-2026.css`
- Read: `src/pages/*.jsx`, `src/components/*.jsx`, related CSS and UI tests

**Interfaces:**
- Consumes: existing CSS variables, page roots, React components, theme selector state.
- Produces: verified file map and design-token usage map; no production-code changes.

- [x] **Step 1:** Inventory all page roots, shared surfaces, active theme selectors, stylesheet import order, and existing UI tests.
- [x] **Step 2:** Review the repository-local UI-UX Pro Max rule set and record applicable accessibility, responsive, CSS, typography, interaction, and performance rules in `docs/superpowers/audits/2026-12-29-uiux-task-1-baseline.md`. The local Python design-search scripts could not be executed in this GitHub-only environment; use the installed skill guidance and existing project token system rather than inventing a new design recipe.
- [x] **Step 3:** Inspect open UI PRs #408 and #433 for overlap; both are non-mergeable and overlap shared visual/test files. Do not merge or cherry-pick unverified changes.
- [x] **Step 4:** Record baseline test/lint/build results and known failures before edits. Baseline `81e450d` has a non-UI production deployment failure: `Preflight current canonical runtime before D1 migration` fails in the `Deploy canonical Cloudflare Worker` job after `Verify source and production build` passes. Do not modify deployment workflow or count this as a UI regression.
- [x] **Step 5:** Confirm retired HOLD/Mutasi routes remain absent using `e2e/mutation-history.spec.js`; explicitly inspect `src/App.jsx`, `src/components/CurvedMenu.jsx`, `src/pages/SyncQueuePage.jsx`, and `src/pages/InputPage.jsx`. No HOLD/Mutasi UI assertions or visual states are to be added; test only that retired routes and menu entries remain absent.

### Task 2: Theme-token and CSS-cascade integrity

**Files:**
- Modify only if tests prove necessary: `src/theme-tokens.css`, `src/uiux-design-system-2026.css`, `src/uiux-unified-3modes-2026.css`, `src/uiux-theme-authority-2026.css`, `src/css-theme-imports.css`
- Test: `src/uiux-design-system.test.js`, `src/uiux-page-system-2026.test.js`, new focused theme regression tests if needed

**Interfaces:**
- Consumes: current `data-theme` values and established semantic CSS variables.
- Produces: stable token contract for surfaces, text, borders, focus, status, spacing, radius, elevation, and motion across all three themes.

- [ ] **Step 1:** Add failing tests for theme token completeness, readable text/surface pairs, focus visibility, and unique theme identity.
- [ ] **Step 2:** Run the focused tests and confirm they fail for the intended missing/incorrect token behavior.
- [ ] **Step 3:** Apply minimal scoped token/cascade fixes; do not append broad global overrides or delete legacy styles without dependency proof.
- [ ] **Step 4:** Re-run focused tests and existing theme regression tests.
- [ ] **Step 5:** Commit the verified theme foundation.

### Task 3: Shared navigation, shell, and warehouse selector

**Files:**
- Inspect/modify as required: `src/components/CurvedMenu.jsx`, `src/components/curved-menu.css`, `src/components/WarehouseSelector.jsx`, `src/warehouse/warehouse-selector.css`, `src/ui-nav-layout.css`, `src/ui-adaptive-device-layout.css`
- Tests: existing component tests plus focused responsive/accessibility tests

**Interfaces:**
- Consumes: existing navigation callbacks, warehouse selection state, theme state.
- Produces: presentation-only navigation and selector refinements; callback signatures and context transitions unchanged.

- [ ] **Step 1:** Add failing tests for accessible names, keyboard operation, active-page state, minimum target sizes, and mobile navigation layout.
- [ ] **Step 2:** Verify the tests fail for the intended UI defects.
- [ ] **Step 3:** Refine spacing, hierarchy, focus/pressed states, and responsive composition without changing navigation or warehouse logic.
- [ ] **Step 4:** Run component tests and Playwright navigation/warehouse-isolation checks.
- [ ] **Step 5:** Commit the verified shell changes.

### Task 4: Login and warehouse entry

**Files:**
- Inspect/modify as required: `src/pages/LoginPage.jsx`, `src/pages/login-page.css`, `src/pages/login/login-robot.css`, `src/pages/login/login-lamp-control.css`, `src/warehouse/warehouse-selector.css`
- Tests: `src/pages/login/LoginPage.visual.test.jsx`, `src/pages/login/LoginRobot3D.test.jsx`, `src/pages/login/LoginLampControl.test.jsx`

**Interfaces:**
- Consumes: existing auth form, login callbacks, robot/lamp component props.
- Produces: clearer visual hierarchy and accessible login presentation; auth behavior and password-manager/paste support unchanged.

- [ ] **Step 1:** Add failing visual/accessibility assertions for login hierarchy, focus, labels, narrow viewports, and theme styling.
- [ ] **Step 2:** Confirm expected failures.
- [ ] **Step 3:** Implement minimal visual fixes without editing auth logic.
- [ ] **Step 4:** Run login tests and mobile browser smoke checks.
- [ ] **Step 5:** Commit the verified login/entry changes.

### Task 5: Dashboard and operational overview

**Files:**
- Inspect/modify as required: `src/pages/DashboardPage.jsx`, `src/pages/dashboardHelpersA.jsx`, `src/pages/dashboardHelpersB.jsx`, `src/ui-beranda-stock-refresh.css`, `src/ui-beranda-unit.css`, `src/ui-home-reminder.css`, `src/uiux-beranda-workflow-2026.css`
- Tests: `src/pages/DashboardPage.stock-comparison.test.jsx` and focused dashboard UI tests

**Interfaces:**
- Consumes: existing dashboard data, stock comparison, PO status, and reminder components.
- Produces: independent dashboard surfaces and clearer information hierarchy; all data selectors and calculations unchanged.

- [ ] **Step 1:** Add failing assertions for section order, independent card surfaces, readable PO states, and responsive stock comparison.
- [ ] **Step 2:** Verify failures reproduce the targeted layout/accessibility defects.
- [ ] **Step 3:** Refine dashboard composition using existing semantic tokens; preserve source-of-truth and calculations.
- [ ] **Step 4:** Run dashboard tests and screenshot checks at 360/390/430/768/1024/1440px.
- [ ] **Step 5:** Commit the verified dashboard changes.

### Task 6: Stock, transaction input, sync queue, and history

**Files:**
- Inspect/modify as required: `src/pages/StokPage.jsx`, `src/pages/stok.css`, `src/pages/InputPage.jsx`, `src/pages/SyncQueuePage.jsx`, `src/pages/RiwayatPage.jsx`, `src/pages/riwayat.css`, `src/pages/riwayat-filter-size.css`, `src/ui-input-transaction-cards.css`, `src/ui-input-cards-3d.css`
- Tests: `src/pages/__tests__/InputPage.test.jsx`, `src/pages/__tests__/RiwayatPage.test.jsx`, `src/data/stokAdapter.test.mjs`, `src/data/riwayatAdapter.test.mjs`, transaction contract tests

**Interfaces:**
- Consumes: existing stock data, original transaction quantities, validation outcomes, sync queue states, and history adapters.
- Produces: more legible operational screens; no transaction payload, quantity, validation, retry, or persistence changes.

- [ ] **Step 1:** Add failing presentation tests for status clarity, form labels, focus order, overflow, and distinct normal queue states (pending, ready, verifying, failed, synced). Explicitly assert that HOLD/Mutasi labels, cards, panels, and actions are not rendered.
- [ ] **Step 2:** Verify the tests fail as expected.
- [ ] **Step 3:** Make scoped visual changes only; preserve all transaction and adapter contracts. Do not introduce or style HOLD/Mutasi UI; preserve the existing retired-route non-exposure.
- [ ] **Step 4:** Run page tests and all transaction/queue contract tests.
- [ ] **Step 5:** Commit the verified operational-page changes.

### Task 7: Purchase orders, notifications, settings, and validation

**Files:**
- Inspect/modify as required: `src/pages/POPage.jsx`, `src/pages/NotificationsPage.jsx`, `src/pages/SettingsPage.jsx`, `src/pages/ValidasiPage.jsx`, `src/po-page-polish.css`
- Tests: `src/pages/POPage.pagination.test.js`, `src/pages/__tests__/NotificationsPage.test.jsx`, related page tests

**Interfaces:**
- Consumes: existing PO, notification, settings, and validation props/state.
- Produces: consistent page-level hierarchy and responsive tables/forms; business rules and settings persistence unchanged.

- [ ] **Step 1:** Add failing tests for page heading hierarchy, accessible form/table labels, state visibility, and narrow-screen layout.
- [ ] **Step 2:** Verify expected failures.
- [ ] **Step 3:** Apply scoped UI fixes only.
- [ ] **Step 4:** Run related page tests and mobile/desktop browser checks.
- [ ] **Step 5:** Commit the verified page refinements.

### Task 8: Rubee Agent and assistant surfaces

**Files:**
- Inspect/modify as required: `src/pages/AIAssistantPage.jsx`, `src/components/AgentMemoryPanel.jsx`, `src/components/AgentReminderPanel.jsx`, `src/components/RubeeMiniFab.jsx`, `src/components/RubeeVoiceAvatar.jsx`, related CSS
- Tests: `src/pages/AIAssistantPage.voice.test.jsx`, `src/components/AgentMemoryPanel.test.jsx`, `src/components/RubeeVoiceAvatar.test.jsx`, `tests/agent-mobile-contract.test.mjs`

**Interfaces:**
- Consumes: existing read-only Agent data, voice, history, and assistant callbacks.
- Produces: readable Agent layout and accessible interaction states; no prompt, tool, API, memory, or mutation behavior changes.

- [ ] **Step 1:** Add failing assertions for responsive Agent layout, voice controls, chat history affordances, and accessibility labels.
- [ ] **Step 2:** Verify expected failures.
- [ ] **Step 3:** Implement visual-only changes.
- [ ] **Step 4:** Run Agent and mobile contract tests.
- [ ] **Step 5:** Commit the verified Agent UI changes.

### Task 9: Cross-page responsive, accessibility, and visual regression gate

**Files:**
- Modify only tests/fixtures when required: `playwright.config.js`, existing Playwright UI smoke tests, focused test files
- No backend, auth, data, or deployment workflow files.

**Interfaces:**
- Consumes: all updated UI pages and theme selectors.
- Produces: reproducible responsive/a11y regression evidence across the approved viewport matrix and themes.

- [ ] **Step 1:** Add/extend Playwright checks for all three themes, every major route, horizontal overflow, visible focus, and warehouse-context preservation.
- [ ] **Step 2:** Run the new checks against the baseline and confirm targeted assertions are meaningful.
- [ ] **Step 3:** Fix only verified presentation defects, one failing assertion at a time.
- [ ] **Step 4:** Run `npm run lint`, `npm test`, `npm run test:agent`, `npm run test:e2e`, and `npm run build`; record exact exit codes and failures.
- [ ] **Step 5:** Review the complete diff for forbidden files/behavior changes and prepare a PR; do not merge or deploy.
