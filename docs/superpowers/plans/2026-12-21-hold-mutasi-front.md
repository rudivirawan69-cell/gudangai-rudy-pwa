# HOLD & MUTASI FRONT Integration Implementation Plan

> **For agentic workers:** Execute task-by-task with TDD; keep all work on `feat/hold-mutasi-chunk50`.

**Goal:** Complete the HOLD and paired CV↔PT mutation integration against the Gudang Depan Apps Script backend 6.8.8, with safe retry and correct HOLD realization accounting.

**Architecture:** The PWA uses a strict HTTP-method/action contract on `/api/front`; Cloudflare authenticates Supabase sessions and applies explicit FRONT write allowlisting before forwarding to Apps Script. The BACK gateway remains untouched. The Apps Script event ledger counts ordinary HOLD realization events separately from paired mutation summary events.

**Tech Stack:** Cloudflare Worker, Apps Script Code.gs, React, Vitest, Node test runner, GitHub Actions.

**Spec:** User-approved requirements in the conversation dated 2026-12-21.

## Global Constraints
- Work only on `feat/hold-mutasi-chunk50`; no merge to `main`, no force-push, no production deploy.
- Preserve `BACKEND_VERSION = "6.6.6+HOLD-SIMPLE+AGENT-KNOWLEDGE"`.
- Set/retain `BACKEND_BUILD = "6.8.8+LOCKED-CHUNK50"`.
- FRONT spreadsheet is `COLD STORAGE DESEMBER '26`; ID supplied by user: `1uMxklhGiDSKGiD07N3PQ9B391CK6on1t8HhAGFGZlmI`.
- Do not modify `/api/back`, BACK isolation, Worker bindings, D1 `0001_*`, `sw.js`, or core `api.js`.
- No generic POST forwarding; only named allowlisted FRONT actions.
- Preserve idempotent `pairId` and `eventId` across retries.

## Files and Responsibilities
- `src/data/holdMutationApi.js`: strict GET/POST client, HTTP and payload error handling, session refresh retry, chunking.
- `src/data/holdMutationApi.test.js`: API contract, errors, token refresh, idempotency and chunk tests.
- `src/components/MutasiHoldRiwayatPanel.jsx`: stable pair ID, ambiguous-result read-back, confirmations.
- `src/components/MutasiHoldRiwayatPanel.test.jsx`: UI retry and confirmation tests.
- `worker.js`: explicit FRONT HOLD action/method allowlist and writer gate; no BACK edits.
- `scripts/test-agent-worker.mjs`: Worker route, allowlist and FRONT/BACK isolation regression tests.
- `Code.gs`: replace stale 6.8.5 branch copy with the supplied 6.8.8 source and correct realized quantity accounting.
- `tests/hold-mutation-accounting.test.mjs`: execute the actual Apps Script accounting function against synthetic event rows.

## Review Focus
- A timed-out request may have written one side: read back before retry and reuse the exact pair ID.
- Duplicate event rows must not inflate realized quantity.
- `HOLD_UPDATE` from a paired mutation must not be counted again on top of `MUTASI_CV_PT`.
- A stale Supabase access token must refresh once; authorization denials must not be retried.
- A read action sent by POST or a write action sent by GET must fail closed.

---

### Task 1: Tests First — API and Worker Contract
- [ ] Add tests for exact GET/POST methods, HTTP errors, `data.ok === false`, chunk size 50, stable pair IDs and event IDs.
- [ ] Add Worker tests for the explicit HOLD action/method allowlist and writer allowlist; assert BACK route code is unchanged.
- [ ] Run the targeted GitHub Actions tests and confirm they fail for the intended missing behavior.

### Task 2: Apps Script Source and HOLD Accounting
- [ ] Replace branch `Code.gs` with the uploaded 6.8.8 source, retaining compatibility version and build markers.
- [ ] Add event-ID deduplication; count `MUTASI_CV_PT:COMPLETED` once and count only `HOLD:COMPLETED` events whose event ID ends in `:HOLD_REALIZED`; explicitly exclude `:HOLD_UPDATE`.
- [ ] Add/run accounting tests for ordinary realization, paired mutation, duplicate rows, and mixed events.

### Task 3: API Client and Session Refresh
- [ ] Implement GET for status/queue/history/recommendations and POST only for paired mutation/release/cancel/setup/bulk.
- [ ] Reject `success:false` and `ok:false`; preserve structured error codes and retryability.
- [ ] On an authentication 401 only, obtain a refreshed Supabase session and retry once with the identical request body; do not retry 403.

### Task 4: Worker FRONT Gateway
- [ ] Enforce exact method-specific HOLD action sets before forwarding.
- [ ] Preserve existing FRONT auth, writer allowlist and secret injection.
- [ ] Verify `/api/back` and its tests are unchanged.

### Task 5: UI Retry Safety
- [ ] Generate and store one pair ID when a mutation dialog opens; reuse it after LOCK_TIMEOUT/network ambiguity.
- [ ] On ambiguous outcomes, read back pair history and active queue before any retry; suppress retry if already completed.
- [ ] Require explicit confirmation before Release and Cancel.

### Task 6: Full Verification and PR
- [ ] Run `npm run test:agent`, `npm test`, `npm run lint`, and `npm run build` through GitHub Actions.
- [ ] Review diffs and changed-file list against forbidden paths.
- [ ] Update PR #406 for review; keep it unmerged and do not deploy production.
