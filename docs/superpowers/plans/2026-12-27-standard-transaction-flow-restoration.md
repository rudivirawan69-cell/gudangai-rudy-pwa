# Standard Transaction Flow Restoration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Remove HOLD/Mutasi from operator UI and normal sync routing while restoring the established per-item transaction/reconciliation rules and retaining the three professional themes.

**Architecture:** Keep the existing application shell, theme authority, queue store, and bulk writer. Remove the automatic HOLD preflight and paired-Mutasi execution path from normal queue processing; normal items flow to the existing per-item validated writer with read-back reconciliation. Retire only user-facing HOLD/Mutasi routes and controls; retain server-side records and historical data.

**Tech Stack:** React 19, Vite, JavaScript ES modules, Vitest, Node test runner, Playwright.

**Spec:** docs/superpowers/specs/2026-12-27-standard-transaction-flow-restoration.md

## Global Constraints
- Do not change Code.gs, Worker, Apps Script, Sheets, Supabase schema/data, auth, bindings, service worker or deployment configuration.
- Preserve stable clientItemId, transactionId, nonce, partial processing, idempotency and read-back-before-retry.
- Retry only on explicit confirmed-not-written evidence; unknown outcomes remain pending verification.
- Keep Soft Light / Soft Clay, Deep Ocean and Graphite Titanium theme IDs, tokens and material systems unchanged.
- No merge, production write, or deployment.

## Review Focus
- A mixed batch with one deterministic failure still commits independent valid items and records each outcome separately.
- Timeout after a possible write must read back by the original identity before any retry.
- Confirmed-not-written retry reuses transactionId, nonce and clientItemId.
- Duplicate IDs with different payloads remain blocked from writing.
- Gudang Belakang isolation and all three theme contracts remain unchanged.

---

### Task 1: Test the restored normal transaction contract

**Files:**
- Create: tests/standard-transaction-flow-contract.test.mjs
- Modify: package.json

**Interfaces:** Tests inspect the normal queue writer, navigation, App route switch, Input and Sync. The test suite must prove no HOLD preflight/paired Mutasi route remains in the normal path and that read-back/idempotent per-item rules remain.

- [ ] Add tests for clean-only normal queue routing, no automatic HOLD staging, no paired Mutasi writer, and no HOLD/Mutasi navigation/routes.
- [x] Add assertions for independent per-item results, stable identity, read-back before retry, and confirmed-not-written-only fallback.
- [x] Add the new contract file to the existing npm test command.
- [x] Added tests before implementation; initial CI exposed the expected old HOLD/Mutasi UI and preflight contracts, which were then replaced with the restored behavior.

### Task 2: Restore normal queue transaction path

**Files:**
- Modify: src/data/api.js
- Test: tests/standard-transaction-flow-contract.test.mjs and tests/transaction-retry-contract.test.mjs

**Interfaces:** syncPendingQueue continues to use submitItems, verifyPendingItem, retryUnwrittenPendingItem, queue persistence and history receipts. It must not call preflightAndStageHolds, stage HOLD, or execute paired Mutasi from the normal queue. Per-item result processing and unknown-outcome reconciliation remain.

- [x] Remove the automatic HOLD preflight and HOLD classification from normal queue processing.
- [x] Keep paired ledger execution opt-in only for legacy reconciliation; the normal queue excludes paired entries and no operator-facing Mutasi route can invoke it.
- [x] Keep duplicate identity conflict detection and APPLIED marker read-back.
- [x] Preserve per-item result handling so failed items do not cancel successful siblings.
- [ ] Run transaction contract tests and focused API tests.

### Task 3: Retire HOLD and Mutasi UI affordances

**Files:**
- Modify: src/App.jsx
- Modify: src/components/CurvedMenu.jsx
- Modify: src/pages/SyncQueuePage.jsx
- Modify: src/pages/InputPage.jsx only where explicit HOLD/Mutasi UI remains.
- Modify: scripts/smoke-pwa-pages.mjs
- Modify: relevant UI contract tests.

**Interfaces:** Keep all remaining route IDs and handlers stable. The main menu contains Beranda, Stok, Input, PO, Agent Rubee AI, Riwayat, Sinkronisasi, Notifikasi, Pengaturan. Sync remains the only queue interface.

- [x] Remove lazy page import and switch cases for HOLD/Mutasi.
- [x] Remove main menu items and disable dedicated HOLD/Mutasi queue rows, counters, actions, and links from Sync.
- [x] Remove Input and Gudang Belakang Mutasi controls, notification modal and AI skill shortcut while preserving normal input and warehouse operations.
- [x] Update browser smoke expectations for the remaining pages.
- [x] Preserve server-side and local historical records; no storage keys or data were deleted.

### Task 4: Verification and review

**Files:**
- Update this plan and execution ledger.

- [ ] Run focused transaction/UI tests (latest CI rerun pending).
- [ ] Run full npm test, npm run lint, and npm run build.
- [ ] Run browser smoke at 360, 390, 430, 768, 1024, and 1440px for all three themes.
- [x] Review diff scope: only frontend/API orchestration, tests, and SDD docs changed; no Code.gs, Worker, Apps Script, Sheets, Supabase, auth, bindings, service worker, or deploy config edits.
- [ ] Request code review and keep PR unmerged/undeployed until operator acceptance.
