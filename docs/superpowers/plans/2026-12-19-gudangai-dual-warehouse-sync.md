# GudangAI Dual-Warehouse Synchronization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a safe operator-facing synchronization center for Gudang Depan and Gudang Belakang with independently verified health, explicit transaction states, idempotent recovery, and source-side confirmation.

**Architecture:** Extend the existing PWA/Worker/Apps Script paths incrementally. Keep FRONT and BACK isolated, keep Sheets authoritative for stock, and use the existing stable transaction identity plus source read-back before any retry. Do not replace the current transaction engine.

**Tech Stack:** React, Vite, Cloudflare Worker, Apps Script, Google Sheets, Supabase Auth/RLS, Cloudflare D1, Vitest/Node test runner, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-gudangai-dual-warehouse-sync-design.md`

## Global Constraints

- Never work directly on `main`; use an isolated branch per PR.
- Do not change canonical production Worker, D1, secrets, bindings, Apps Script deployment, or production spreadsheets during implementation.
- Do not use production data sources or credentials in preview.
- Keep FRONT and BACK routing and spreadsheet identity isolated.
- Keep Google Sheets authoritative for stock; do not write formulas, Stock CV/PT, Dashboard, or PO.
- Keep Rubee operational data access read-only; mutation remains draft/review only.
- Keep tracing disabled in production unless separately approved.
- A transaction is confirmed only by source-side read-back evidence.
- Ambiguous outcomes must enter `NEEDS_VERIFICATION`; never blind retry.
- All UI statuses include text/icon, not color alone.

## Review Focus

- A timeout after the server applies a write must not create a second stock movement; test same transaction ID read-back.
- A successful health configuration check with an unreachable Apps Script gateway must not appear green; test configured vs reachable.
- FRONT data returned from a BACK probe (or vice versa) must fail closed; test wrong warehouse identity.
- A source read-back with a mismatched item, quantity, date, or transaction ID must not be marked confirmed; test every mismatch.
- An unauthorized or cross-user request must not reveal queue/history/draft data; test session identity and RLS ownership.

---

### Task 1: Restore source-file integrity and CI baseline

**Files:**
- Modify: `src/pages/SyncQueuePage.jsx`
- Modify: `src/data/api.js`
- Modify: `src/uiux-page-system-2026.test.js`
- Test: existing application and UI authority suites

**Interfaces:**
- Consumes: existing Sync Queue and API module interfaces.
- Produces: valid JavaScript/JSX source without pasted Markdown fences; shared UI authority tests use regex literals that actually detect forbidden constructs.

- [ ] Verify both source files do not begin or end with Markdown code fences.
- [ ] Verify the UI authority regex matches a representative forbidden string and does not match a safe CSS declaration.
- [ ] Run `npm test`, `npm run test:agent`, `npm run lint`, and `npm run build`.
- [ ] Run GitHub Actions E2E and PWA responsive smoke checks on the PR commit.

### Task 2: Map existing health/read-back contracts before adding endpoints

**Files:**
- Inspect: `worker.js`
- Inspect: `src/data/api.js`
- Inspect: current Apps Script FRONT and BACK gateway handlers
- Inspect: existing health and source read-back tests
- Create/modify tests only after confirming current contracts

**Interfaces:**
- Consumes: existing authenticated read-only endpoints and current source-read-back envelope.
- Produces: a checked contract map for FRONT/BACK probe actions, warehouse identity, source-read timestamp, safe reason codes, and current transaction identity fields.

- [x] Initial trace: `GET /api/agent/diagnostics` already authenticates with Supabase and probes FRONT via Sheets `ping` and BACK via BACK `health` independently; existing Worker tests verify isolation and credential redaction.
- [ ] Complete the contract trace through both Apps Script handlers and confirm source timestamps/warehouse identity semantics; current route returns configured/reachable/code only and does not yet prove freshness.
- [ ] Extend the existing diagnostic route rather than adding a duplicate endpoint; select only safe read-only probes and preserve the current response fields for compatibility.
- [ ] Write failing tests for wrong warehouse identity, missing source timestamp, invalid payload, and unreachable gateway.
- [ ] Document exact route names and response fields in the implementation PR before coding.
- [ ] Confirm no probe can call a write action.

### Task 3: Add independent FRONT/BACK health service

**Files:**
- Modify: `worker.js` only if an authenticated aggregate route is required.
- Modify: existing API/data adapter module selected in Task 2.
- Create: focused health adapter module only if current module boundaries justify it.
- Test: focused Worker and adapter tests.

**Interfaces:**
- Produces: `getWarehouseHealth(warehouse)` returning `{ warehouse, status, checkedAt, sourceReadAt, reasonCode }`.
- Allowed `status`: `CONFIGURED | REACHABLE | STALE | DEGRADED | UNAVAILABLE | UNKNOWN`.
- FRONT and BACK results are returned independently; a failure in one does not imply the other is healthy or unavailable.

- [ ] Add tests proving CONFIGURED alone is not REACHABLE.
- [ ] Add tests proving FRONT and BACK are probed independently.
- [ ] Add tests for stale timestamps and safe failure codes.
- [ ] Implement the smallest adapter/route that satisfies the tests.
- [ ] Verify the health operation is read-only and does not expose secrets.

### Task 4: Build Synchronization Center UI

**Files:**
- Modify: existing synchronization page and navigation only where necessary.
- Create: focused UI subcomponents only if consistent with current page patterns.
- Modify: page-scoped CSS only.
- Test: UI contract and Playwright tests.

**Interfaces:**
- Consumes: independent health results and queue/history records.
- Produces: responsive UI with health cards, queue counters, filters, transaction details, and status-specific actions.

- [ ] Add tests for independent FRONT/BACK cards and all health states.
- [ ] Add tests for empty, loading, offline, stale, degraded, and error states.
- [ ] Add tests for mobile widths 360, 375, 390, 414, and 430 px.
- [ ] Implement status text/icon and keyboard focus; do not rely on color alone.
- [ ] Preserve existing routes, auth flow, navigation, and page behavior.

### Task 5: Formalize transaction-state mapping and idempotent recovery

**Files:**
- Inspect/modify: `src/data/api.js`
- Inspect/modify: queue persistence and existing transaction read-back adapters.
- Modify: Worker/Apps Script only if the existing contract cannot provide the required evidence.
- Test: queue, API, Worker, and Apps Script contract tests.

**Interfaces:**
- Consumes: stable `clientItemId`/transaction identity and current source read-back result.
- Produces: deterministic state transitions among `DRAFT`, `QUEUED`, `PROCESSING`, `CONFIRMED`, `HOLD`, `NEEDS_VERIFICATION`, `REJECTED`, `FAILED`, and `DUPLICATE`.

- [ ] Add failing tests for timeout-before-write, timeout-after-write, duplicate ID, and mismatched read-back.
- [ ] Ensure retry first checks source using the original transaction identity.
- [ ] Keep ambiguous results in NEEDS_VERIFICATION and disable blind retry.
- [ ] Preserve HOLD as distinct from completed stock write.
- [ ] Verify retry does not generate a new transaction identity or duplicate ledger row.

### Task 6: Verify authorization, warehouse isolation, and data invariants

**Files:**
- Modify only the owning Worker/API/RLS modules if a tested defect is found.
- Test: Worker authorization, Supabase RLS, Apps Script write boundaries, and UI action permissions.

- [ ] Test missing/expired session.
- [ ] Test user ID spoofing in request body.
- [ ] Test FRONT user not authorized for BACK write and the reverse.
- [ ] Test forbidden writes to formula columns, Stock CV/PT, Dashboard, and PO.
- [ ] Test cross-user queue, history, and mutation-draft access.
- [ ] Keep Rubee read-only and mutation drafts approval-gated.

### Task 7: Full preview validation and regression

**Files:**
- Modify: tests and preview-only configuration only when needed.
- No production config changes.

- [ ] Run `npm test`, `npm run test:agent`, `npm run lint`, and `npm run build`.
- [ ] Run Playwright E2E and PWA page smoke tests at required mobile/desktop widths.
- [ ] Validate preview with deterministic fixtures/placeholders only.
- [ ] Confirm preview cannot reach production spreadsheet endpoints or use production credentials.
- [ ] Attach workflow URLs, commit SHA, test totals, and failure details to the PR.

### Task 8: Independent GitHub review and release gate

**Files:** no application files; review only.

- [ ] Review each PR independently for scope, permissions, data integrity, test coverage, and rollback.
- [ ] Confirm all required checks pass on the exact head SHA.
- [ ] Confirm no unresolved Critical/Important review comments.
- [ ] Confirm D1 changes, if any, are additive and backward-compatible with a documented recovery procedure.
- [ ] Confirm production tracing remains disabled unless separately approved.
- [ ] Record candidate main SHA and release notes.
- [ ] Stop before production deployment; obtain explicit operator approval as a separate step.

## PR boundaries

- **B0:** source integrity and CI baseline repair.
- **B1:** read-only FRONT/BACK health contract and implementation.
- **B2:** Synchronization Center UI.
- **B3:** transaction state, idempotency, and source read-back.
- **B4:** authorization/data-invariant regression suite.
- **B5:** final preview integration and release review.

Do not combine B1–B5 into one large PR. Do not merge any PR automatically after checks pass.
