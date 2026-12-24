# GudangAI-69 Professional Three-Theme UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the ineffective recolor-only UI layer with three visibly distinct material systems and page-specific professional layouts across the primary PWA.

**Architecture:** Put complete semantic material tokens in `uiux-theme-authority-2026.css`; put page composition in a new `uiux-professional-pages-2026.css` loaded after token authority; add scoped `ui-page-root` markers and restrained markup cleanup in existing pages. Keep all operational logic untouched.

**Tech Stack:** React, CSS, Vite, Vitest, existing Tailwind utility classes.

**Spec:** `docs/superpowers/specs/2026-12-24-professional-three-theme-ui.md`

## Global Constraints
- Soft Light is Soft Clay dominant with Neumorphism supporting.
- Deep Ocean is Layered 3D Depth dominant.
- Graphite Titanium is Layered 3D Depth with strong titanium/gold contours.
- Preserve all operational handlers, state, API contracts, auth, routing, queue/sync, Worker, Apps Script, database, and warehouse isolation.
- Minimum 44px touch targets and visible focus; support 360–1440px layouts.
- Do not merge or deploy production without explicit approval.

## Review Focus
- Switching theme while already inside a page must restyle all page surfaces without stale inline hardcoded colors.
- Long item names, IDs, status labels and large quantities must wrap or truncate safely without horizontal overflow.
- Empty, loading, error, and active states must preserve status visibility and keyboard access.
- Fixed dialogs, sticky headers and bottom navigation must respect mobile safe areas.
- Gudang Belakang must not inherit front-warehouse page composition selectors.

---

### Task 1: Canonical three-theme material recipes

**Files:**
- Modify: `src/uiux-theme-authority-2026.css`
- Modify: `src/hooks/useTheme.jsx`
- Modify: `src/warehouse/WarehouseSelector.jsx`
- Test: `src/uiux-professional-rebuild.test.js`

**Interfaces:** theme IDs remain `soft_light`, `deep_ocean`, `graphite_titanium`; semantic CSS tokens remain the only page-facing theme API.

- [x] RED: tests assert exact Soft Clay tokens, independent Deep Ocean and Graphite palettes, three unique shadow recipes, and correct warehouse CTA colors.
- [x] Verify the tests fail against current authority (Soft Light currently #E5EEFA/#155EEF and the other two lack complete final material tokens).
- [x] GREEN: replace the final theme blocks with complete palettes, surface elevations, borders, highlights, CTA tokens and focus colors; update browser theme colors.
- [x] Run theme tests and the full unit suite.

### Task 2: Page frame and composition primitives

**Files:**
- Create: `src/uiux-professional-pages-2026.css`
- Modify: `src/css-theme-imports.css`
- Modify: `src/uiux-professional-rebuild.test.js`

**Interfaces:** CSS page selectors consume existing page root classes plus `ui-page-root`; no component behavior API is added.

- [x] RED: assert that page composition CSS exists, is imported after theme authority, defines responsive grid/ledger/bento patterns, and has explicit theme material hooks.
- [x] GREEN: add responsive frame, heading/action rows, compact filter rails, bento blocks, ledger rows, nested-surface flattening, theme-specific page materials and safe-area behavior.
- [x] Run page system tests and lint.

### Task 3: Operational pages and content hierarchy

**Files:**
- Modify: `src/pages/DashboardPage.jsx`
- Modify: `src/pages/StokPage.jsx`
- Modify: `src/pages/InputPage.jsx`
- Modify: `src/pages/POPage.jsx`
- Modify: `src/pages/RiwayatPage.jsx`
- Modify: `src/pages/SyncQueuePage.jsx`
- Modify: `src/components/MutationHistoryDashboard.jsx`
- Modify: `src/components/MutasiHoldRiwayatPanel.jsx`

**Interfaces:** existing page props, data and handlers remain unchanged; only root/surface class names and nonessential copy may change.

- [x] RED: assert all operational page roots opt into the page composition layer and required content labels remain present.
- [x] GREEN: add page-root markers, align page headings/actions, flatten card-in-card patterns, apply dashboard bento and history ledger, compact copy without removing operational warnings or status.
- [x] Run component tests, transaction/hold contract tests and lint.

### Task 4: Login, Rubee, settings and notifications

**Files:**
- Modify: `src/pages/LoginPage.jsx`
- Modify: `src/pages/AIAssistantPage.jsx`
- Modify: `src/pages/SettingsPage.jsx`
- Modify: `src/pages/NotificationsPage.jsx`
- Modify: `src/warehouse/WarehouseSelector.jsx`
- Test: `src/uiux-professional-rebuild.test.js`

**Interfaces:** auth, voice, navigation, theme switching and notification handlers remain unchanged.

- [x] RED: assert roots adopt the page system, theme picker shows true material labels and no obsolete Blue Pro Glass fallback remains.
- [x] GREEN: refine login stage, Rubee hero/chat hierarchy, compact theme cards, collapse non-primary technical details, and make notifications an inbox/ledger layout.
- [x] Run login/auth, assistant voice, notifications, warehouse selector and theme tests.

### Task 5: Final verification and review

**Files:**
- Modify: `docs/superpowers/plans/2026-12-24-professional-three-theme-ui.md`

- [x] Run full `npm test`, `npm run lint`, `npm run build`.
- [ ] Run browser smoke tests at 360, 390, 430, 768, 1024 and 1440px across all three themes.
- [ ] Inspect preview screenshots for Login, Dashboard, Stok, Input, PO, Riwayat, Agent, Settings, Sync, Notifications, HOLD and Mutasi.
- [x] Verify no transaction/data files changed; browser isolation assertion is included in the smoke suite.
- [ ] Report exact remaining failures; keep PR draft until acceptance evidence is complete.

