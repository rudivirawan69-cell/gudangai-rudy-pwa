# Input-to-Synchronization Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Input persist the complete transaction and hand off immediately to Sync, where live preflight routes clean rows to bulk Spreadsheet writes and HOLD rows to the existing HOLD/Mutasi workflow.

**Architecture:** Input is a durable local outbox producer only. `syncPendingQueue` is the single routing owner: it preflights outbound groups, stages confirmed HOLD rows through the existing backend action, and submits only clean rows through the existing bulk writer. Existing read-back, retry, and idempotency controls remain authoritative.

**Tech Stack:** React, JavaScript ES modules, localStorage outbox, Apps Script backend actions, Vitest/Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-22-input-sync-hold-routing-design.md`

## Global Constraints
- No merge to `main` and no production deploy.
- Keep work on `360-featmutation-complete-supabase-backed-cvpt-draft-approval-and-paired-transaction-execution`.
- Never send HOLD/rejected/unverified rows to `bulkTransaction`.
- Preserve clientItemId, transactionId, nonce, read-back verification, paired mutation ledger, and existing Worker writer allowlist.
- Input must navigate to `sync` only after durable queue verification.

## Review Focus
- Entirely HOLD transaction: all rows must be staged and routed without an empty clean bulk write.
- Mixed clean/HOLD/rejected transaction: each row must enter exactly one lane.
- Partial HOLD staging failure: no affected row may be marked successful or removed.
- Preflight timeout or malformed index: no spreadsheet write for unclassified rows.
- Duplicate submit/retry: same clientItemId must not create a second HOLD or Spreadsheet transaction.

---

### Task 1: Input durable handoff

**Files:**
- Modify: `src/pages/InputPage.jsx`
- Test: `tests/hold-mutasi-preflight-contract.test.mjs`

**Interfaces:**
- Consumes: existing `stagePendingTransaction`, `onNavigate`.
- Produces: full cart persisted in outbox with `autoSend: true`; unconditional successful navigation to `sync`.

- [ ] Write failing contract test proving Input does not call preflight/HOLD actions, stages `items` (not `cleanItems`), and navigates only to `sync`.
- [ ] Run the focused contract test and confirm it fails on the current implementation.
- [ ] Replace Input-side preflight, HOLD staging, timeout navigation, and split counters with a single full-transaction stage.
- [ ] Run the focused contract test.

### Task 2: Sync owns classification and routing

**Files:**
- Modify: `src/data/api.js`
- Test: `tests/hold-mutasi-preflight-contract.test.mjs`

**Interfaces:**
- Consumes: `callBackendAction`, `stageHoldFromPreflight`, `submitItems`, existing queue and history helpers.
- Produces: Sync preflight classification, HOLD staging, clean-only bulk submit, and safe per-item finalization.

- [ ] Add failing source-contract tests for preflight-before-write, clean-only bulk writes, stable IDs for HOLD staging, and retained rejected rows.
- [ ] Run the focused contract test and confirm it fails.
- [ ] Add a bounded preflight helper that remaps chunk-local indices and validates every response index.
- [ ] In `syncPendingQueue`, preflight only outbound groups before any write; stage HOLD rows with original clientItemId/date/qty; mark them confirmed only after successful OPEN response; submit only `bersih`.
- [ ] Preserve failure and ambiguity behavior so rejected/unclassified rows remain in `PENDING_VERIFY`.
- [ ] Run focused contract tests.

### Task 3: Whole-path regression verification

**Files:**
- Modify: `tests/hold-mutasi-preflight-contract.test.mjs`
- Verify: `package.json` scripts and existing test suite.

- [ ] Add regression assertions for all-HOLD and mixed routing invariants, duplicate identity, and no clean bulk call for empty clean subsets.
- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Review the final diff for changes outside scope; do not merge or deploy.

