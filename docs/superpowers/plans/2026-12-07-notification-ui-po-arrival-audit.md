# Notification, UI Surface, and PO Arrival Audit Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement task-by-task. Steps use checkbox syntax.

**Goal:** Verify and improve notification bulk-read behavior, independent card surfaces across PWA pages, and PO arrival status correctness without changing operational write paths.

**Architecture:** Keep the current React/Vite design system and page-scoped styles. Test PO data reconciliation at the existing backend/worker/UI boundaries; any correction must be minimal and regression-tested. Notification behavior already exists and should be preserved unless tests expose a gap.

**Tech Stack:** React, Vite, Tailwind utility classes, CSS theme tokens, Vitest, Testing Library, Playwright smoke scripts, Google Apps Script, Cloudflare Worker.

**Spec:** `docs/superpowers/specs/2026-12-07-notification-ui-po-arrival-audit-design.md`

## Global Constraints
- No stock, PO creation, inbound transaction write, auth, spreadsheet, queue, or sync logic changes unless a proven PO read-only calculation defect requires a narrowly scoped correction.
- Preserve `BACKEND_VERSION=6.6.6+HOLD-SIMPLE+AGENT-KNOWLEDGE`.
- Preserve production domain `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/`.
- Keep production deploy gated behind successful tests, smoke checks, and operator approval.
- Use existing theme tokens and installed UI UX Pro Max rules; do not add dependencies or invent a new design system.
- Bulk-read action is visible only while unread count > 0.

## Review Focus
- Bulk action refresh returns zero unread and removes the action card; no notification records are deleted.
- PO status string conflicts with ordered/received quantity.
- PO rows with duplicate item names or missing PO identity must not receive another row's inbound quantity.
- Inbound transactions outside the PO's date window, returns, and transfers must not count as arrivals.
- Previous-week PO archive must remain isolated from the active week.
- Nested surfaces must be detected without flattening semantic layout containers or interactive item cards.

---

### Task 1: Confirm notification bulk-read behavior

**Files:**
- Inspect: `src/pages/NotificationsPage.jsx`
- Test: `src/pages/__tests__/NotificationsPage.test.jsx`

- [ ] Add/adjust a regression test proving the action is present when unread > 0 and absent at zero.
- [ ] Assert bulk action calls `markNotificationsRead()` exactly once and refreshes both list and unread count.
- [ ] Run the focused Vitest test; expected pass against existing implementation or a specific failing assertion if a gap exists.
- [ ] Do not change notification storage or event contracts.

### Task 2: Audit PO status reconciliation

**Files:**
- Inspect: `Code.gs:getStatusPO`
- Inspect: `worker.js:normalizePOItem/buildPOPeriodResponse/handleStatusPO`
- Inspect: `src/components/StatusPOHub.jsx:normalizeStatusPO`
- Inspect: `src/pages/DashboardPage.jsx:normalizeStatusPO`
- Inspect: `src/pages/dashboardHelpersA.jsx:normalizeStatusPO`
- Test: existing PO/Worker test files or a focused new regression test.

- [ ] Write failing tests for textual status conflicting with quantity.
- [ ] Write failing tests for duplicate names, absent PO identity, date boundaries, returns/transfers, and prior-week isolation where test harness supports source behavior.
- [ ] Run tests and verify they fail for the expected reason.
- [ ] Correct only confirmed read/normalization defects; prefer quantity-derived status when both quantities are present.
- [ ] Do not change PO submit/confirm/write API behavior.
- [ ] Run focused tests, then the full project test suite.

### Task 3: Cross-page card independence audit

**Files:**
- Inspect: `src/pages/{DashboardPage,InputPage,StokPage,POPage,AIAssistantPage,RiwayatPage,SettingsPage,SyncQueuePage,NotificationsPage}.jsx`
- Inspect: `src/uiux-page-system-2026.css`, `src/index.css`, and page-scoped CSS.
- Test: `src/uiux-page-system-2026.test.js`, `scripts/smoke-pwa-pages.mjs`

- [ ] Inventory every page's card surfaces and distinguish real cards from layout/grouping containers.
- [ ] Add targeted regression assertions for unnecessary nested surfaces found in the audit.
- [ ] Remove only redundant surface styling/wrappers; retain independently meaningful cards, focus states, labels, and action targets.
- [ ] Remove only explanatory copy that is redundant or nonfunctional; preserve operational instructions and required context.
- [ ] Verify all three themes and mobile/desktop page smoke checks.

### Task 4: Final verification and review

**Files:** all changed files only.

- [ ] Run focused notification and PO tests.
- [ ] Run the full test suite, lint, build, and Playwright smoke tests.
- [ ] Review diff for accidental changes to API/write/auth/sync/stock/PO creation paths.
- [ ] Request a code review; resolve critical and important findings.
- [ ] Commit and open a PR from `audit/notification-ui-po-arrival-2026-12-07` to `main`.
- [ ] Do not merge or deploy production until the operator approves the verified PR.
