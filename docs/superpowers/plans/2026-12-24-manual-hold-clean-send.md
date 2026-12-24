# Manual HOLD and Clean Bulk Send Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Move insufficient outbound lines to the dedicated HOLD page explicitly from Input and make Sync automatically send only clean positive-quantity rows through bulkTransaction.

**Architecture:** Input owns the operator-facing live-stock check and explicit HOLD action. The existing append-only HOLD endpoint persists a separate HOLD event with read-back and no main-sheet write. The durable outbox carries only the remaining clean basket; Sync consumes its one-shot auto-send marker and submits without another HOLD classification.

**Tech Stack:** React, JavaScript ES modules, localStorage/IndexedDB outbox, Apps Script backend, Node/Vitest contract tests.

**Spec:** docs/superpowers/specs/2026-12-24-manual-hold-clean-send-design.md

## Global Constraints
- No merge to main, production Apps Script write, spreadsheet mutation, or production deploy.
- An insufficient Barang Keluar line is held in its entirety; never split quantities.
- No zero-quantity transaction may pass client or backend validation.
- Manual HOLD must be read-back confirmed and must report mainSheetWrite=false.
- Sync must not call preflightAndStageHolds or classify items into HOLD.
- Keep paired Mutasi processing isolated behind includePairedMutations.
- Preserve stable clientItemId, idempotency, PENDING_VERIFY reconciliation, and queue durability.
- Bulk chunks default to 25 and never exceed 50; keep chunks sequential.

## Review Focus
- Stale or demo stock snapshot: Input blocks send and preserves the basket.
- HOLD endpoint returns STOCK_BECAME_AVAILABLE or ambiguous read-back: item remains in the basket and is not duplicated.
- Duplicate HOLD click/retry: same clientItemId resolves to the same HOLD event.
- Stock changes after Input validation: bulkTransaction rejects without any main-sheet write or qty=0 row.
- Empty clean basket after all lines moved to HOLD: no empty bulk request is created and no navigation to a fake success state occurs.

---

### Task 1: Contract tests for manual HOLD and clean send

**Files:** Create tests/manual-hold-clean-send-contract.test.mjs; modify tests/hold-mutasi-preflight-contract.test.mjs; modify package.json.

**Interfaces:** Consumes existing InputPage, SyncQueuePage, api.js, and Code.gs source. Produces regression coverage for explicit HOLD staging, clean-only outbox, automatic single-stage Sync, no zero qty, and bounded bulk writes.

- [ ] Write failing source-contract tests for the new behavior.
- [ ] Run the focused tests in CI and confirm they fail against the old two-stage implementation.
- [ ] Update obsolete contract assertions that currently require preflight/classify-only/commit-ready behavior.
- [ ] Commit the failing tests before implementation.

### Task 2: Explicit HOLD action in Input

**Files:** Modify src/pages/InputPage.jsx; test tests/manual-hold-clean-send-contract.test.mjs.

**Interfaces:** Consumes callBackendAction(action, params, method), stockCatalog, and stagePendingTransaction. Produces handleMoveToHold(item, qty) which stages original full qty; cart row displays remaining stock and shortage; successful read-back removes only that item from the cart.

- [ ] Add failing assertions for live stock display, explicit HOLD action, server read-back, and cart removal only after confirmation.
- [ ] Implement HOLD action using the same clientItemId and mainSheetWrite=false contract.
- [ ] Block clean send when outbound stock is unavailable, demo, or below requested qty; block HOLD marker in normal transaction notes.
- [ ] Stage only remaining clean rows with autoSend=true; verify all IDs before navigation.
- [ ] Run focused tests.

### Task 3: One-stage automatic Sync and clean-only writer

**Files:** Modify src/data/api.js and src/pages/SyncQueuePage.jsx; test tests/manual-hold-clean-send-contract.test.mjs.

**Interfaces:** Consumes existing outbox mutation lock, syncPendingQueue, submitItems, and verifyPendingItem. Produces claimPendingAutoSend() which consumes each auto-send marker once; syncPendingQueue reconciles uncertain writes and sends clean rows directly without HOLD classification; Sync auto-starts once after Input navigation.

- [ ] Add failing assertions that Sync has no preflight/classify-only/commit-ready stages.
- [ ] Implement one-shot auto-send claim and direct background queue processing.
- [ ] Remove automatic HOLD classification from syncPendingQueue; preserve paired mutation path and read-back.
- [ ] Reject zero qty and HOLD-marked normal transaction payloads before bulk write.
- [ ] Keep bulkTransaction sequential with chunk size 25 and hard cap 50.
- [ ] Run focused tests.

### Task 4: Backend fail-closed and regression verification

**Files:** Modify Code.gs; test tests/manual-hold-clean-send-contract.test.mjs; verify npm test and npm run build.

**Interfaces:** Consumes existing validateTransactionRequest_, bulkTransactionAppendOnly, and stageHoldFromPreflight_. Produces zero quantity rejection at backend validation; bulk shortage remains a no-write rejection; HOLD stage remains append-only with no main-sheet write.

- [ ] Add failing backend source assertions for qty=0 rejection and stock-race no-write.
- [ ] Reject qty <= 0 globally in transaction validation.
- [ ] Preserve bulk stock-race rejection and HOLD event-only write contract.
- [ ] Run focused tests, full npm test, and build in GitHub Actions.
- [ ] Review PR diff and CI; do not merge or deploy.