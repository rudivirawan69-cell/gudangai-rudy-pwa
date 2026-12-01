# Gudang Belakang Transaction UI/UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add a complete BACK-only transaction workflow and improve the existing BACK workspace presentation without changing the backend or FRONT experience.

**Architecture:** Keep `BackWarehouseApp.jsx` as the dedicated BACK workspace. Extend its existing `createBackApi` integration with local component state for transaction mode, cart, review, and submission; keep BACK drafts in a BACK-specific localStorage key. Rework only its stylesheet and add component tests.

**Tech Stack:** React 19, Vite, Vitest, React Testing Library, existing `createBackApi`, existing warehouse normalizers, Lucide React.

**Spec:** `docs/superpowers/specs/2026-12-01-back-transaction-ui-design.md`

## Global Constraints

- No Worker, Apps Script, Supabase auth, spreadsheet, transaction contract, queue, deployment workflow, or Wrangler configuration changes.
- Do not enable `GUDANGAI_BACK_WRITES_ENABLED`; preserve the existing server-side safety gate.
- Do not write through the FRONT queue or reuse FRONT local draft keys.
- Do not merge FRONT and BACK stock, history, transaction IDs, timestamps, or source status.
- No automatic splitting of a transaction above 35 items.
- Keep the existing BACK-only top header and its blue identity intact.
- Mobile-first at 360px; validate 360, 375, 768, and 1024px widths.
- Touch targets at least 44px high, visible focus, labeled controls, and reduced-motion support.

## Review Focus

- BACK writes are disabled: draft and stable idempotency ID must remain available.
- Network timeout after server acceptance: never generate a new transaction ID automatically.
- KELUAR/RUSAK exceeds current BACK balance: block before submit and retain item.
- CV/PT/BAHAN_BAKU SKU prefix mismatch: prevent adding or submitting.
- Entity filter changes while a cart exists: do not silently discard or relabel existing cart rows.

---

### Task 1: Transaction workflow tests

**Files:**
- Create: `src/warehouse/__tests__/BackWarehouseApp.test.jsx`

**Interfaces:**
- Consumes: existing default export `BackWarehouseApp({ onBack })`.
- Produces: regression coverage for transaction modes, BACK API payload, stock guard, write-gate failure, and 35-item cap.

- [ ] Add tests before implementation.
- [ ] Confirm CI reports expected failures because the transaction tab/form is not implemented.
- [ ] Keep test assertions on visible UI and actual API call payload.

### Task 2: BACK transaction and workspace UI

**Files:**
- Modify: `src/warehouse/BackWarehouseApp.jsx`
- Modify: `src/warehouse/back-warehouse.css`

**Interfaces:**
- Consumes: `createBackApi()`, `api.getAllStock()`, `api.getTransactionHistory()`, `api.submitTransaction(payload)`, `normalizeBackStockItem`, `normalizeHistoryEntry`.
- Produces: Ringkasan/Transaksi/Stok/Riwayat tabs; MASUK/KELUAR/RUSAK transaction cart; review/confirmation; BACK-only draft persistence; success/error states.

- [ ] Implement item search from BACK stock only.
- [ ] Implement entity/date/type selection and per-item quantity/note controls.
- [ ] Enforce entity prefix, positive quantity, 35-item maximum, and stock guard for KELUAR/RUSAK.
- [ ] Keep a stable `clientTxId` for a draft until success or explicit clear.
- [ ] Submit only via `api.submitTransaction`; preserve draft on errors including `BACK_WRITES_DISABLED`.
- [ ] Refresh BACK stock/history after confirmed success.
- [ ] Update BACK visual hierarchy and responsive styling without changing header behavior.

### Task 3: Verification and review

**Files:**
- Test: `src/warehouse/__tests__/BackWarehouseApp.test.jsx`

- [ ] Run `npm test -- src/warehouse/__tests__/BackWarehouseApp.test.jsx`.
- [ ] Run `npm test`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build`.
- [ ] Inspect responsive UI at 360, 375, 768, and 1024px and check keyboard/focus/contrast.
- [ ] Review the final diff for FRONT, Worker, Apps Script, auth, queue, and deployment changes.

## Execution notes

- The work is isolated on remote feature branch `feat/back-transaction-ui-ux-20261201` because this session has GitHub connector access but no local repository checkout or outbound GitHub network access.
- Local test execution is unavailable in this environment; GitHub Actions PR verification is the authoritative execution gate. Do not claim tests pass until actual CI logs show it.
- Ruling: use a remote feature branch instead of a local Git worktree — the sandbox cannot resolve github.com, while the connected GitHub integration can create an isolated branch and PR; cost if wrong is that local-only tooling checks cannot run here.
- Production deploy and PR merge are explicitly out of scope.
