# GudangAI-69 System-Wide Visual Refresh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Replace the fragmented visual cascade with one token-led presentation system and refine every operator screen plus Rubee 69 without changing operational behavior.

**Architecture:** Introduce a single canonical theme-token and surface layer, then migrate shared layout primitives and individual page compositions in bounded slices. Remove legacy visual imports only after their selectors have been mapped and their responsibilities have replacements; retain React behavior and all operational modules unchanged.

**Tech Stack:** React 19, Vite 8, CSS custom properties, existing Three.js mascot, Vitest, Oxlint, Playwright.

**Spec:** docs/superpowers/specs/2026-12-21-gudangai-visual-system-design.md (design commit 9309a402)

## Global Constraints

- Work only on branch uiux/system-wide-visual-refresh-2026-12-21.
- No merge to main, no deployment, and no production configuration changes.
- No changes to authentication, authorization, route behavior, warehouse switching, transaction rules, stock/PO calculations, API contracts, sync, storage semantics, D1, Supabase, Worker, Apps Script, spreadsheet, or navigation behavior.
- Keep existing theme identifiers soft_light, deep_ocean, and graphite_titanium; do not rename persisted theme values to hyphenated variants.
- Preserve Gudang Depan/Gudang Belakang operational and preference isolation.
- Preserve the protected global app header and its behavior.
- No new runtime dependency unless a verified requirement cannot be met with the existing stack.
- No new !important declarations. Remove existing ones from migrated presentation rules; any unavoidable survivor must be isolated, documented with its exact selector and reason, and approved before implementation.
- Theme switching may change only visual token values/material treatment; component geometry and reserved layout dimensions remain invariant.
- Maintain semantic stock/PO status colors across all themes and WCAG AA text contrast (4.5:1 for normal body text).
- Respect prefers-reduced-motion and provide a low-cost fallback for expensive visual effects and Rubee rendering.
- Every implementation task ends with its own focused test/verification and a reviewable commit.

## Review Focus

1. Legacy CSS selectors with high specificity or !important may still win after migration; test computed styles and scan the built CSS for forbidden declarations.
2. Existing theme IDs are underscore values; test actual ThemeProvider switching and persisted preferences rather than assuming new hyphenated selectors.
3. Long stock/PO/history tables may need local horizontal scrolling without page-level overflow; test narrow viewports with real content.
4. Login mascot sizing depends on its parent layout; test the measured stage at mobile/tablet/desktop and on SVG fallback, not just the canvas.
5. Rubee state visuals must follow existing state/audio callbacks only; test idle/listening/thinking/speaking/error/offline presentation without changing state ownership or audio behavior.

---

## File map and ownership

### Canonical presentation files

- Modify: src/css-theme-imports.css — reduce imports to the canonical token, shared-surface, and page-style entry points after each legacy stylesheet has been migrated and retired.
- Modify: src/theme-tokens.css — replace overlapping legacy token definitions with compatibility aliases only where needed during migration; final theme values belong to the canonical authority.
- Modify: src/uiux-theme-authority-2026.css — become the sole authority for the three theme scopes, material recipes, semantic colors, focus states, and theme-invariant geometry.
- Modify: src/uiux-design-system-2026.css and src/uiux-unified-3modes-2026.css — inspect, merge unique still-used responsibilities into the canonical system, then retire redundant declarations/imports.
- Modify: src/index.css — remove presentation duplication and conflicting global sizing/overflow rules; retain only genuine app-wide document/layout foundations and do not change header behavior.
- Create: src/uiux-foundation-2026.css — canonical spacing, typography, responsive gutters, focus, motion, and geometry tokens shared by every page.
- Create: src/uiux-surfaces-2026.css — reusable open, bento, capsule, ledger, recessed, floating-glass, and focal-stage surface recipes. Surface recipes must not set page-specific business state or behavior.
- Create: src/uiux-pages-2026.css — page composition rules grouped by explicit page root scopes; no global utility selector collisions.

### Page and component presentation targets

- Login: src/pages/login/login-robot.css and src/pages/login/LoginRobot3D.jsx. CSS owns stage geometry and fallback animation. JSX may change only presentational markup/visual parameters and must preserve current props, state sources, audio callbacks, pointer behavior, fallback, and cleanup.
- Login page shell: src/pages/LoginPage.jsx plus its directly imported presentation stylesheet(s), after confirming exact import ownership.
- Beranda: src/pages/DashboardPage.jsx and its directly imported presentation stylesheet(s); preserve all data selectors, actions, and component behavior.
- Stok: src/pages/StokPage.jsx and its directly imported presentation stylesheet(s).
- Input: src/pages/InputPage.jsx and its directly imported presentation stylesheet(s).
- PO: src/pages/POPage.jsx and its directly imported presentation stylesheet(s).
- Riwayat: src/pages/RiwayatPage.jsx and its directly imported presentation stylesheet(s).
- Agent AI: src/pages/AIAssistantPage.jsx and its directly imported presentation stylesheet(s); preserve message, tool, audio, and composer behavior.
- Pengaturan: src/pages/SettingsPage.jsx and its directly imported presentation stylesheet(s); preserve theme preference and settings semantics.
- Remaining operator screens: src/pages/SyncQueuePage.jsx, src/pages/NotificationsPage.jsx, src/components/MutationHistoryDashboard.jsx and their directly imported presentation stylesheets. Visual-only changes; preserve queue and mutation behavior.
- App shell: src/App.jsx is inspection-only by default. Modify only if a purely presentational wrapper is proven necessary; do not change routing, auth, warehouse selection, effects, or data flow.
- Tests: add or extend focused tests under existing src/pages and tests conventions; add visual theme/geometry checks without rewriting unrelated operational tests.
- Do not change: src/data/**, src/hooks/** business/auth/sync behavior, src/warehouse/** operational logic, src/worker/**, functions/**, API assembly, database migrations, Apps Script, or deployment workflows.

### Legacy stylesheet retirement inventory

These are candidate legacy/overlap layers from the current import graph. Before deleting any file, map every selector to a replacement and search all imports/usages. Remove only after replacement coverage and page tests pass.

- src/ui-polish-light.css
- src/ui-contrast-3d.css
- src/ui-3d-glass-fix.css
- src/ui-input-riwayat-3d.css
- src/ui-input-cards-3d.css
- src/ui-beranda-unit.css
- src/ui-refinement-v69.css
- src/ui-3d-soft-balance.css
- src/ui-operator-tasks.css
- src/ui-home-reminder.css
- src/theme-enterprise-overrides.css
- src/ui-three-page-themes.css
- src/ui-beranda-stock-refresh.css
- src/ui-fullscreen-layout.css
- src/ui-theme-regression-fix.css
- src/ui-consolidation-v9.css
- src/ui-hybrid-glass-final.css
- src/uiux-page-system-2026.css
- src/app-ui-v2.css
- src/ui-enterprise-precision.css
- src/ui-human-operator-refinement.css
- src/ui-nav-layout.css
- src/ui-input-transaction-cards.css
- src/po-page-polish.css
- src/uiux-pro-max-contrast-2026.css
- src/uiux-agent-theme-fix-2026.css
- src/theme-s-skeuomorphism.css
- src/theme-n-arctic-replacement.css
- src/gudang69-prototype-theme.css
- src/uiux-unified-3modes-2026.css (merge unique responsibilities first)
- src/uiux-design-system-2026.css (merge unique responsibilities first)
- src/theme-tokens.css (retain only compatibility aliases if still required; do not remove canonical token API prematurely)

The current import list also includes src/uiux-theme-authority-2026.css as the final authority; it is migrated in place rather than retired. The current src/index.css contains many late overrides and !important declarations and must be audited by selector group before deleting or relocating rules.

---

## Implementation tasks

### Task 1 — Baseline inventory and visual regression harness

**Files:**
- Inspect: src/css-theme-imports.css, src/index.css, src/theme-tokens.css, src/uiux-theme-authority-2026.css, src/uiux-design-system-2026.css, src/uiux-unified-3modes-2026.css, all candidate legacy stylesheets listed above.
- Inspect: each page/component target in the file map.
- Test: existing test suite and Playwright configuration; add tests only where a stable current test pattern exists.

- [ ] Record exact selector/import ownership and identify all !important, hardcoded colors, radius, shadow, spacing, font, backdrop-filter, and cross-page selectors.
- [ ] Record the current test baseline with npm test, npm run lint, npm run build, and npm run test:e2e where environment and credentials permit. Separate pre-existing failures from new failures.
- [ ] Add a visual regression matrix for theme IDs soft_light, deep_ocean, graphite_titanium and viewports 360, 375, 430, 768, 1024, 1280, 1440.
- [ ] Capture baseline screenshots and console errors for Login, Beranda, Stok, Input, PO, Riwayat, Agent AI, Pengaturan, Sinkronisasi, Notifikasi, and mutation history where the test environment supports them.
- [ ] Commit inventory and test harness only; no runtime behavior change.

### Task 2 — Canonical theme tokens and shared geometry

**Files:**
- Create: src/uiux-foundation-2026.css
- Modify: src/uiux-theme-authority-2026.css
- Modify: src/theme-tokens.css
- Test: theme-token and theme-switching tests.

- [ ] Define explicit theme scopes using existing values: html[data-theme="soft_light"], html[data-theme="deep_ocean"], and html[data-theme="graphite_titanium"].
- [ ] Centralize page gutters, safe-area spacing, spacing scale, typography scale, radius tiers, border widths, elevation, focus ring, motion timing/easing, and backdrop-filter budget as CSS custom properties.
- [ ] Implement Soft Light as Soft Clay with subtle Neumorphism and selective Frosted Glass; Deep Ocean as Layered 3D Depth with restrained Neon Edge and selective Frosted Glass; Graphite Titanium as restrained Skeuomorphic Metal with Layered Depth and firmer Neumorphism.
- [ ] Keep all geometry tokens identical across themes so switching themes cannot change dimensions or trigger layout shift.
- [ ] Keep semantic stock/PO status tokens consistent and verify body text contrast >= 4.5:1 for all three themes.
- [ ] Verify focus-visible, hover, active, and disabled states for buttons, inputs, tabs, chips, and links.
- [ ] Remove duplicate token declarations from legacy token files only after reference search confirms no consumers are orphaned.

### Task 3 — Shared surface primitives and CSS cascade consolidation

**Files:**
- Create: src/uiux-surfaces-2026.css
- Modify: src/css-theme-imports.css
- Modify: src/index.css
- Modify: src/uiux-design-system-2026.css
- Modify: src/uiux-unified-3modes-2026.css
- Retire candidate legacy stylesheets only after selector migration and test proof.

- [ ] Implement surface recipes: open/borderless, asymmetric/bento, capsule/ribbon, ledger/ticket rows, recessed tray, floating glass controls, and sculptural focal stage.
- [ ] Scope selectors under explicit page/component roots; prohibit broad element selectors from styling unrelated pages.
- [ ] Consolidate import order to foundation -> theme tokens -> shared surfaces -> page composition, with one authoritative declaration per component state.
- [ ] Replace hardcoded visual values with tokens in migrated CSS; eliminate duplicate/conflicting selectors and all !important in migrated presentation rules.
- [ ] Limit backdrop-filter to selected focal/overlay surfaces and add a non-blur fallback using @supports.
- [ ] Add a CSS audit check for duplicate selector blocks, forbidden !important, legacy theme selectors, and imported stylesheet retirement status.
- [ ] Verify CSS output and computed styles before deleting each old stylesheet.

### Task 4 — App-wide layout foundations and responsive behavior

**Files:**
- Modify: src/index.css
- Modify: src/uiux-pages-2026.css
- Modify: page-root wrappers only where presentational structure is necessary.

- [ ] Standardize page gutter, section rhythm, content max width, grid breakpoints, and typography hierarchy without changing app header or navigation behavior.
- [ ] Use content-driven heights and min-width:0; keep overflow local to tables/lists that require it.
- [ ] Establish page-level priority: primary action/status first, supporting context second, detail/history/utilities last.
- [ ] Verify no page-level horizontal overflow or clipped primary content at every required viewport.
- [ ] Verify all three themes preserve identical component boxes and reserved space.

### Task 5 — Login and Rubee 69 focal stage

**Files:**
- Modify: src/pages/login/login-robot.css
- Modify: src/pages/login/LoginRobot3D.jsx only for visual rendering and state presentation.
- Modify: src/pages/LoginPage.jsx only if presentational structure needs adjustment.
- Test: login mascot component tests and Playwright login visual checks.

- [ ] Measure the login parent layout and replace the unconstrained height:100% dependency with an explicit responsive stage contract.
- [ ] Preserve WebGL/Three.js path, SVG fallback, keyboard/pointer behavior, reduced-motion support, audio callbacks, and resource cleanup.
- [ ] Style the existing idle, listening, thinking, speaking, error, and offline states from their existing state source; do not introduce a new business state machine.
- [ ] Make lighting/material accents follow the active theme without altering canvas/stage dimensions.
- [ ] Use physically smooth non-bouncy easing; ensure fallback is legible and stable when WebGL/audio is unavailable.
- [ ] Verify low-spec fallback, reduced-motion, resize, unmount, and WebGL context-loss paths where supported.

### Task 6 — Beranda and operational overview

**Files:**
- Modify: src/pages/DashboardPage.jsx only for presentational grouping/markup.
- Modify: page-scoped dashboard stylesheet(s), then consolidate into src/uiux-pages-2026.css.
- Test: dashboard component and responsive visual tests.

- [ ] Recompose stock comparison, CV/PT context, PO status, and primary actions using open surfaces, bento emphasis, and compact status ribbons.
- [ ] Preserve all dashboard data bindings, values, event handlers, and navigation targets exactly.
- [ ] Ensure PO status/actions are not visually nested or obscured; retain existing action reachability.
- [ ] Keep the protected app header unchanged.

### Task 7 — Stok and Input screens

**Files:**
- Modify: src/pages/StokPage.jsx and src/pages/InputPage.jsx only for presentational grouping/markup.
- Modify: directly imported page stylesheets, then migrate to src/uiux-pages-2026.css.
- Test: existing Stok/Input component tests and narrow-screen visual checks.

- [ ] Stok: prioritize key filters/status and quantities, then item context and details; use ledger rows and responsive filter ribbons.
- [ ] Input: prioritize transaction-type selection and required entry controls; use recessed control trays and clear primary action hierarchy.
- [ ] Preserve validation, field names, controlled values, submit handlers, write rules, and all transaction semantics exactly.
- [ ] Verify touch targets >= 44px and keyboard focus visibility.

### Task 8 — PO and Riwayat screens

**Files:**
- Modify: src/pages/POPage.jsx and src/pages/RiwayatPage.jsx only for presentational grouping/markup.
- Modify: directly imported page stylesheets, then migrate to src/uiux-pages-2026.css.
- Test: existing PO/Riwayat tests and visual checks.

- [ ] PO: group summary/status, item rows, date/arrival context, and actions in a clear hierarchy without nested card backgrounds.
- [ ] Riwayat: use ledger/ticket rows, tabular numeric alignment, compact filters, and readable detail expansion.
- [ ] Preserve PO status calculations, arrival data, filters, sort behavior, and all event handlers.
- [ ] Verify long-list performance and local scrolling without document overflow.

### Task 9 — Agent AI, Pengaturan, and remaining operator screens

**Files:**
- Modify: src/pages/AIAssistantPage.jsx
- Modify: src/pages/SettingsPage.jsx
- Modify: src/pages/SyncQueuePage.jsx
- Modify: src/pages/NotificationsPage.jsx
- Modify: src/components/MutationHistoryDashboard.jsx
- Modify: only their directly imported presentation stylesheets and consolidate into src/uiux-pages-2026.css.
- Test: page-level tests and theme/viewport visual checks.

- [ ] Agent AI: clarify message hierarchy, Rubee/avatar focus, conversation spacing, and composer surface without changing message/tool/audio logic.
- [ ] Pengaturan: unify control groups and theme previews; preserve exact theme preference behavior and storage.
- [ ] Sinkronisasi, Notifikasi, and mutation history: use status ribbons and ledger rows; preserve all queue, notification, and mutation behavior.
- [ ] Verify Gudang Belakang remains operationally and visually isolated where its own theme/context is applied.

### Task 10 — Retire legacy layers and enforce CSS hygiene

**Files:**
- Modify: src/css-theme-imports.css
- Modify: src/index.css
- Delete candidate legacy stylesheets only when unused and fully migrated.
- Test: CSS hygiene audit and complete test suite.

- [ ] Search repository imports and selector usage for each candidate legacy stylesheet.
- [ ] Remove one legacy layer at a time after its replacement is covered; do not bulk-delete files based on filename alone.
- [ ] Remove dead classes and obsolete theme aliases only after JSX and test reference scans prove they are unused.
- [ ] Confirm zero duplicate conflicting declarations for migrated selectors and zero !important in the presentation layer.
- [ ] Confirm there are no stale theme IDs or abandoned selectors; preserve compatibility only where a live consumer requires it and document why.
- [ ] Review the complete diff to prove no operational file or API/state behavior changed.

### Task 11 — Final acceptance and evidence report

**Files:**
- Test and documentation only; no additional feature scope.

- [ ] Run npm test, npm run lint, npm run build, and npm run test:e2e; run relevant targeted tests after any fix.
- [ ] Verify all three themes for contrast >= 4.5:1, focus-visible, hover, active, disabled, and no geometry/layout shift when switching themes.
- [ ] Verify widths 360, 375, 430, 768, 1280, and 1440 px; include 1024 px as an additional regression checkpoint.
- [ ] Verify all scoped pages, no horizontal overflow, no clipped content, no console errors, and Rubee WebGL/SVG fallback plus reduced-motion behavior.
- [ ] Verify operational contract by reviewing changed-file paths and running existing non-visual regression tests; do not modify operational tests to mask failures.
- [ ] Report exact commands, pass/fail results, known environment limitations, baseline failures, screenshots/evidence, and any remaining !important exception.
- [ ] Stop at the branch. Do not merge, release, or deploy until all tests pass and the user gives separate explicit approval.

## Execution gate

This document is a proposed implementation plan only. No application source code has been changed. After user approval, execute tasks in order on the isolated branch, with review gates after each page group. Any required change outside the visual-only file boundary must be stopped and presented for approval rather than implemented.
