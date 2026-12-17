# Hold Mutation Auto-Resume Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically create a durable Mutasi task for each held daily-outgoing item, keep its source item visible in Sinkronisasi, and resume the original outgoing transaction exactly once only after both mutation legs have server-confirmed read-back.

**Architecture:** Use Supabase as the durable cross-device coordination ledger for HOLD source tasks, retain the existing paired mutation execution ledger and the existing `api.js` stock writer/outbox, and let the authenticated PWA resume source transactions only after the execution ledger is COMPLETED. Keep local queue state as an outbox/cache, not the sole record of the source task. Never introduce a second spreadsheet writer or a background worker that bypasses the existing transaction path.

**Tech Stack:** React 19, Vite, JavaScript ES modules, Vitest, Node test runner, Supabase REST + RLS migrations, existing Cloudflare Worker routes, existing Apps Script transaction gateway.

**Spec:** `docs/superpowers/specs/2026-12-18-hold-mutation-auto-resume-design.md`

## Global Constraints

- Preserve the existing CV/PT spreadsheet write path and existing `api.js` transaction writer.
- Backend compatibility is a hard gate: the latest Library candidate `Code.gs-6.8.1-PO-ARRIVAL-RECONCILIATION-CANDIDATE.gs` currently clamps insufficient `Barang keluar` quantity to zero and appends HOLD text. Do not route mutation legs or resumed source transactions through it until an explicitly authorized, idempotent server-side exception is designed, tested, and separately reviewed. A client-only bypass is forbidden.
- Keep a HOLD source item in Sinkronisasi until the original outgoing transaction is read-back verified.
- The authoritative pure CV↔PT catalog contains 62 rows: 50 `CV- ↔ PT-` and 12 `BBCV- ↔ BBPT-`; the filtered transcription is `shared/official-mutation-pairs.csv`. Never infer a pair from a similar name or prefix. Sixteen CV↔WK and two CV↔MM rows are excluded from the pure catalog (WK/MM still classify as PT for direction labels).
- `CV-`/`BBCV-` map to CV; `PT-`/`BBPT-`/`WK-`/`MM-` map to PT; WK/MM are not separate entities.
- The 33 standalone items must not be auto-paired. Two catalog rows (`CV-0079 ↔ PT-0039`, `CV-0090 ↔ PT-0053`) have conflicting size/weight descriptions and must be `IDENTITY_REVIEW` until confirmed.
- The operator chooses mutation quantity; do not cap it by stock, surplus, minimum, shortage, or recommendation.
- HOLD and negative/low stock are informational, not preflight blockers.
- Invalid/missing pair identity, invalid direction, invalid quantity, invalid warehouse, or malformed source identity must be caught before Kirim.
- Sheet Keluar description is exactly `Mutasi ke entitas CV` or `Mutasi ke entitas PT`; Sheet Masuk description is exactly `Mutasi dari entitas CV` or `Mutasi dari entitas PT`. Derive from direction, not SKU prefix.
- Mutation completion requires both legs APPLIED with matched server read-back. Each leg has separate idempotency keys `<execution_id>:OUT` and `<execution_id>:IN`; recover forward only, never delete Sheets rows.
- Source outgoing is a separate event and is written once only after mutation COMPLETED.
- Retries, timeouts, refreshes, and multiple devices must use stable idempotency identities. Supabase claim is atomic compare-and-swap with `locked_by`, `locked_until`, and lease/token. `max_resume_attempts = 1` for the source write cycle; after COMPLETED mutation, a still-negative balance does not send the source back to HOLD. Preserve the original business transaction date; store actual execution timestamp separately.
- Never delete a source queue item before its source outgoing write is read-back verified.
- Do not change PO, Stock Akhir formulas, source-of-truth rules, Agent/Rubee direct-write, general Auth, unrelated UI, `BACKEND_VERSION`, Wrangler bindings, or production configuration.
- No production deployment or real stock writes in tests.

## Review Focus

- Duplicate HOLD event after refresh or two devices → one durable source task and one mutation execution.
- Mutation quantity differs from original outgoing quantity → preserve both independently; do not silently rewrite either.
- One mutation leg succeeds and the other times out → keep source HOLD; reconcile by exact IDs; never re-send confirmed leg blindly.
- Source outgoing times out after mutation completion → read-back/retry source only; do not repeat mutation.
- Negative live balance or unavailable/stale stock read → display truthful value/state; do not infer a pair or block solely due to balance.

---

## Repository map and file responsibilities

### Existing files to modify

- `src/ai/mutationAdvisor.js`: remove name-based/stock-surplus decision-making from HOLD path; keep generic advisor behavior only where still used elsewhere.
- `src/data/mutationDrafts.js`: draft and execution repository; add source-task APIs and safe operator quantity update.
- `src/data/api.js`: paired outbox metadata, stable IDs, source task resume integration, and exact queue lifecycle; remain the only stock writer.
- `src/pages/SyncQueuePage.jsx`: automatic durable HOLD staging, visible HOLD state, and source-task refresh; remove manual-only handoff.
- `src/pages/InputPage.jsx`: operator mutation quantity, pair identity, preflight, and submit flow for tasks originating from HOLD; retain existing non-HOLD workflows.
- `src/components/MutationRecommendationCard.jsx`: paired entity presentation, both codes and balances, operator quantity, Hold informational state, inline validation.
- `src/components/MutationHistoryDashboard.jsx`: show lifecycle states and remove misleading manual EXECUTED action.
- `src/data/mutationDrafts.test.js`: repository contract tests.
- `src/data/api.test.js` (create if no existing API test module): paired queue and source resume tests.
- `src/ai/mutationAdvisor.test.js` (create): official-pair lookup and HOLD behavior tests.
- `src/pages/SyncQueuePage.test.jsx` (create if test setup supports page rendering): auto-stage and retained source tests.
- `src/pages/InputPage.test.jsx` (create if test setup supports page rendering): quantity/preflight behavior.
- `tests/mutation-history.test.mjs`: Worker route authorization/validation regression.
- `scripts/test-agent-worker.mjs`: static/contract assertions only where existing suite relies on source structure.

### New files

- `supabase/migrations/<timestamp>_create_hold_mutation_tasks.sql`: durable source task, payload, state, ownership, and RLS.
- `shared/officialMutationPairs.js`: exact generated official pair map, only after the official spreadsheet data is supplied and independently checked.
- `shared/officialMutationPairs.test.js`: count, uniqueness, prefix/entity, and pair membership tests.
- `src/data/holdMutationTasks.js`: narrow Supabase repository for task lifecycle, claims, status transitions, and recovery.
- `src/data/holdMutationTasks.test.js`: repository idempotency, concurrency, and RLS/error handling tests.
- `src/data/mutationPreflight.js`: pure validation of transaction identity and pair integrity; balances do not gate quantity.
- `src/data/mutationPreflight.test.js`: validation tests.
- `docs/superpowers/reports/hold-mutation-test-evidence.md`: implementation verification record, created after tests.

## Interfaces locked by this plan

### Durable HOLD task

`hold_mutation_tasks` stores:
- `id` UUID primary key.
- `source_client_item_id` text UNIQUE, stable identity of original held item.
- `source_transaction_id` text NOT NULL.
- `created_by` UUID references auth.users.
- `warehouse_id` text NOT NULL (use the exact existing warehouse identifier; do not invent a default).
- `source_entity` CV/PT; `source_sku`, `source_name`, `source_unit`.
- `source_quantity` numeric > 0 and `source_transaction_date` date.
- `source_payload` JSONB, constrained to an object and validated against allowed source transaction fields.
- `pair_cv_sku`, `pair_pt_sku` nullable until exact official mapping resolves.
- `draft_id` nullable unique FK to `agent_mutation_drafts`.
- `execution_id` nullable unique FK to `agent_mutation_executions`.
- `status`: `HOLD_MUTATION_REQUIRED`, `HOLD_MUTATION_PENDING`, `MUTATION_PROCESSING`, `MUTATION_PARTIAL`, `MUTATION_RECONCILIATION_REQUIRED`, `READY_TO_SYNC`, `SOURCE_SYNCING`, `SOURCE_PENDING_VERIFY`, `SOURCE_SYNCED`, `PAIR_NOT_FOUND`, `REJECTED`.
- `claim_token`, `claimed_by`, `claimed_at`, `last_error`, `source_readback`, `created_at`, `updated_at`, `source_synced_at`.

### Repository interfaces

Create `src/data/holdMutationTasks.js` with:
- `stageHoldMutationTask({ accessToken, userId, sourceItem, warehouseId, sourcePayload }) -> Promise<{ task, created }>`
- `listHoldMutationTasks({ accessToken, statuses = [], limit = 100 }) -> Promise<Task[]>`
- `getHoldMutationTaskBySourceId({ accessToken, sourceClientItemId }) -> Promise<Task|null>`
- `claimHoldMutationTask({ accessToken, taskId, userId, claimToken }) -> Promise<Task>` — compare-and-swap claim; do not steal a live claim.
- `transitionHoldMutationTask({ accessToken, taskId, expectedStatuses, nextStatus, patch = {} }) -> Promise<Task>` — conditional update/read-back.
- `linkHoldMutationExecution({ accessToken, taskId, draftId, executionId }) -> Promise<Task>`
- `listResumableHoldMutationTasks({ accessToken, limit = 50 }) -> Promise<Task[]>`

Create `src/data/mutationPreflight.js` with:
- `resolveOfficialMutationPair({ entity, sku, pairs }) -> { cvSku, ptSku, counterpartSku, sourceEntity, targetEntity } | { errorCode, message }`
- `validateHoldMutationInput({ sourceTask, pair, quantity, warehouseId }) -> { valid, errors }`
Validation errors are data integrity errors only. No stock-balance comparison, stock-minimum comparison, or HOLD status check may reject an otherwise valid mutation.

Extend `src/data/mutationDrafts.js`:
- `updateAgentMutationDraftQuantity({ accessToken, draftId, expectedStatus, quantity }) -> Promise<Draft>`; only a pending, unapproved draft can change quantity; use conditional update and read-back.
- Existing `createAgentMutationExecution()` and `updateAgentMutationExecutionSide()` remain canonical for paired ledger identity and read-back status.

Extend `src/data/api.js`:
- `resumeHeldSourceTransaction({ task, accessToken }) -> Promise<{ status, result? }>`; stages the original source item using its original `clientItemId`, source type/entity/date/warehouse and original quantity, sets `autoSendRequested: true`, then invokes the existing queue sync path only after the durable task claim succeeds.
- The source payload must be identical to the originally held transaction fields. Do not create a new client item ID.
- Existing `stagePairedMutationQueue()` remains the only paired local outbox staging function; its leg descriptions become direction-derived.

- [ ] Verify the five user-approved name variants against unit, weight/size, pack/content, and product specification in the source workbook before setting `specification_verified=true` or enabling runtime mapping: CV-0011/PT-0012, CV-0034/PT-0004, CV-0094/PT-0055, CV-0005/PT-0006, CV-0009/PT-0037. If any specification differs or cannot be proven, keep that pair in `IDENTITY_REVIEW` and block mutation.

## Task 1: Official mapping data gate and deterministic pair resolver

**Files:**
- Create: `shared/officialMutationPairs.js`
- Create: `shared/officialMutationPairs.test.js`
- Create: `src/data/mutationPreflight.js`
- Create: `src/data/mutationPreflight.test.js`
- Modify: `src/ai/mutationAdvisor.js`

**Dependency:** Filtered transcription `shared/official-mutation-pairs.csv` contains 62 pure pairs: 50 CV↔PT and 12 BBCV↔BBPT. The 16 CV↔WK and 2 CV↔MM rows are excluded from the pure catalog; WK/MM remain PT for direction labels. Before runtime use, independently compare every CSV row to `Stok Gabungan Per Divisi` columns H/I. Two rows (`CV-0079 ↔ PT-0039`, `CV-0090 ↔ PT-0053`) have size/weight conflicts and must resolve to `IDENTITY_REVIEW`, not `READY`. The 33 standalone items remain unpaired.

- [ ] Step 1: Add failing tests asserting exactly 62 unique pure official pair rows (50 CV/PT + 12 BBCV/BBPT), no duplicate CV or PT-side code, correct prefix classification, and no inferred pair for standalone codes.
- [ ] Step 2: Run `npx vitest run shared/officialMutationPairs.test.js src/data/mutationPreflight.test.js`; confirm missing module/exports fail.
- [ ] Step 3: Import the verified official spreadsheet export, normalize whitespace/case without altering the code, classify CV/BBCV as CV and PT/BBPT/WK/MM as PT, and create `shared/officialMutationPairs.js` with the exact rows.
- [ ] Step 4: Implement `resolveOfficialMutationPair()` as exact code lookup only; return an explicit pair-not-found error for any unmatched code.
- [ ] Step 5: Implement `validateHoldMutationInput()` for source task, official pair, positive finite quantity, CV/PT direction, and exact warehouse identity. Assert stock values `150` and `2`, and negative balances, do not invalidate quantity `50`.
- [ ] Step 6: Change `buildHoldMutationOption()` so it cannot choose a pair by matching name or compute an operator quantity from surplus/shortage. Keep any separate recommendation behavior not used by HOLD unchanged.
- [ ] Step 7: Run focused tests and review the generated pair file against the supplied spreadsheet row-for-row.

**Acceptance:** Exactly 62 pure authoritative pairs; no fuzzy fallback; 16 CV↔WK and 2 CV↔MM excluded from pure catalog; 33 standalone remain unpaired; the two conflicting-size rows are identity-review blocked; low/negative stock does not gate mutation.

## Task 2: Durable cross-device HOLD task schema

**Files:**
- Create: `supabase/migrations/<timestamp>_create_hold_mutation_tasks.sql`
- Create: `src/data/holdMutationTasks.js`
- Create: `src/data/holdMutationTasks.test.js`

**Interfaces:** Implements the repository interfaces defined above. The migration is additive and does not modify existing stock, PO, Auth, or agent memory tables.

- [ ] Step 1: Write migration contract tests (SQL/source tests) for unique `source_client_item_id`, required warehouse provenance, positive source quantity, valid entity/status constraints, foreign keys, RLS enabled, authenticated-only grants, and role-gated policies for owner/operator/spv.
- [ ] Step 2: Write repository tests for first insert, duplicate source ID, ambiguous insert response followed by read-back, unauthorized RLS denial, stale claim, live claim conflict, and conditional state transition.
- [ ] Step 3: Run `npx vitest run src/data/holdMutationTasks.test.js`; confirm expected failures.
- [ ] Step 4: Add the additive Supabase migration. Persist the complete original source payload required for later resume, including source type, entity, date, item ID, SKU, name, unit, quantity, description, and warehouse ID. Validate payload fields server-side and do not store access tokens/secrets.
- [ ] Step 5: Implement the repository with Supabase REST, JWT bearer, minimal selected fields, idempotent insert + read-back, compare-and-swap status transitions, and claim expiration/recovery.
- [ ] Step 6: Run repository and migration contract tests. Review the exact RLS expressions against existing `agent_mutation_drafts` and `agent_mutation_executions` policies.
- [ ] Step 7: Produce a migration review note; do not apply the migration to production in this task.

**Acceptance:** A HOLD task is durable and discoverable from another authorized device; duplicate creation and duplicate claims are rejected safely.

## Task 3: Make HOLD staging automatic and non-destructive

**Files:**
- Modify: `src/pages/SyncQueuePage.jsx`
- Modify: `src/data/holdMutationTasks.js`
- Create/modify: `src/pages/SyncQueuePage.test.jsx`

**Interfaces:** Use `stageHoldMutationTask()` and `listHoldMutationTasks()`. Do not call `recordMutationHistory()` as a best-effort substitute for durable task creation.

- [ ] Step 1: Write failing tests: a qualifying outgoing HOLD automatically stages one task; repeated refresh creates no duplicate; task creation failure leaves source queue untouched and visibly reports the error; inbound/damaged/non-HOLD items do not create tasks.
- [ ] Step 2: Run focused SyncQueue tests and confirm failure.
- [ ] Step 3: Add a deterministic `isDailyOutgoingHold(row)` predicate limited to `barangKeluar`/outgoing daily rows and explicit HOLD classification. Do not treat every FAILED/ERROR as a stock Hold.
- [ ] Step 4: On queue hydration/refresh, stage each eligible source task idempotently. Persist the task before showing "notifikasi Mutasi tersedia"; never remove the source row.
- [ ] Step 5: Display source item as `HOLD — Menunggu Mutasi` with task creation/reconciliation status; remove manual-only `Siapkan Mutasi` dependency while retaining a retry/reconcile action if task persistence fails.
- [ ] Step 6: Add notification/deep-link state from durable task ID; refresh task list when the Mutasi page opens.
- [ ] Step 7: Run SyncQueue tests and existing sync queue regression tests.

**Acceptance:** Source remains in Sinkronisasi until SOURCE_SYNCED; a durable task and notification appear automatically exactly once.

## Task 4: Operator quantity and preflight validation

**Files:**
- Modify: `src/pages/InputPage.jsx`
- Modify: `src/components/MutationRecommendationCard.jsx`
- Modify: `src/data/mutationDrafts.js`
- Modify: `src/data/mutationPreflight.js`
- Create/modify: `src/pages/InputPage.test.jsx`

**Interfaces:** Uses `resolveOfficialMutationPair()`, `validateHoldMutationInput()`, `updateAgentMutationDraftQuantity()`, and existing draft/execution repository methods.

- [ ] Step 1: Write failing tests that operator quantity 50 remains 50 when source stock is 150, target stock is 2, or either balance is negative; quantity 0, non-finite, missing official pair, invalid warehouse, or mismatched entity fail before submit.
- [ ] Step 2: Run focused tests and confirm failure.
- [ ] Step 3: Add task-origin context to the Mutasi route/page without changing unrelated Input transaction modes.
- [ ] Step 4: Render one paired CV/PT view with both official SKUs, both live balances, source/destination labels, source HOLD quantity, and prominent editable operator quantity. Display HOLD and low/negative balance as informational.
- [ ] Step 5: Bind Kirim disabled state only to preflight integrity errors and in-flight submission; show the exact error next to the affected field.
- [ ] Step 6: Persist the operator quantity in the pending draft with conditional update/read-back before approval; approved draft quantity becomes immutable.
- [ ] Step 7: Verify exact descriptions: Sheet Keluar `Mutasi ke entitas CV` / `Mutasi ke entitas PT`; Sheet Masuk `Mutasi dari entitas CV` / `Mutasi dari entitas PT`. Confirm direction-based entity mapping including WK/MM→PT.
- [ ] Step 8: Run page/component and draft repository tests.

**Acceptance:** Operator controls the quantity; pair identity is exact; Hold/stock status never blocks; malformed transaction data is blocked before Kirim.

## Task 5: Atomic paired outbox and verified mutation completion

**Files:**
- Modify: `src/data/api.js`
- Modify: `src/data/mutationDrafts.js`
- Modify: `src/pages/InputPage.jsx`
- Modify: `tests/mutation-history.test.mjs`
- Create/modify: `src/data/api.test.js`

**Interfaces:** Uses existing `createAgentMutationExecution()`, `stagePairedMutationQueue()`, `updateAgentMutationExecutionSide()`, and `resolvePendingItem()`.

- [ ] Step 1: Write failing tests for both legs staged with same operator quantity, deterministic descriptions, stable leg IDs, duplicate approval/queue rejection, one-sided success, ambiguous timeout, and read-back-required COMPLETED state.
- [ ] Step 2: Run focused API and ledger tests and confirm failure.
- [ ] Step 3: Extend paired outbox entries with durable `holdMutationTaskId`, `executionId`, and `side` metadata; validate both legs exist and have matching quantity/date/warehouse before queue mutation.
- [ ] Step 4: Generate description by actual direction and business entity; do not use code prefix as sheet label.
- [ ] Step 5: Make ledger updates conditional and idempotent; never mark a leg APPLIED without `readback.matched === true`.
- [ ] Step 5a: Before enabling writes, add a backend contract for authorized paired-mutation/source-resume mode that preserves requested quantity even when live stock is insufficient, while keeping ordinary outgoing HOLD policy unchanged. Server must validate task/execution identity, per-side idempotency, role/authorization, and exact quantity. If a secure server-side authorization cannot be established, stop this feature's write integration.
- [ ] Step 6: Mutation completion event is emitted only after ledger read-back shows `source_status=APPLIED`, `target_status=APPLIED`, and `status=COMPLETED`.
- [ ] Step 7: On partial success, keep the successful leg verified and retry/reconcile only the unresolved leg using the same ID; never enqueue a replacement transaction.
- [ ] Step 8: Run API, mutation ledger, Worker route, and history tests.

**Acceptance:** Mutasi COMPLETED is evidence-backed and idempotent; no duplicate paired stock write.

## Task 6: Auto-resume original daily outgoing transaction

**Files:**
- Modify: `src/data/holdMutationTasks.js`
- Modify: `src/data/api.js`
- Modify: `src/pages/SyncQueuePage.jsx`
- Create/modify: `src/data/holdMutationTasks.test.js`
- Create/modify: `src/data/api.test.js`

**Interfaces:** Uses `listResumableHoldMutationTasks()`, `claimHoldMutationTask()`, `transitionHoldMutationTask()`, and `resumeHeldSourceTransaction()`.

- [ ] Step 1: Write failing tests: only COMPLETED mutation tasks become resumable; source payload and original client item ID are preserved; source quantity is independent of mutation quantity; concurrent devices cannot both claim; failed source write remains pending; source timeout triggers read-back before retry.
- [ ] Step 2: Run tests and confirm failure.
- [ ] Step 3: Add a resumable-task poll on app/SyncQueue activation and after mutation completion. Use a short, bounded poll/revalidation tied to app lifecycle; do not create a permanently running timer when page is hidden.
- [ ] Step 4: Atomically claim the task through one Supabase compare-and-swap operation (`PENDING/READY_TO_SYNC → PROCESSING/SOURCE_SYNCING`) that sets `locked_by`, `locked_until`, and lease/token. Only the winner may stage. Use `max_resume_attempts = 1` for the original source write cycle; do not re-trigger HOLD due solely to insufficient/negative stock. Stage the original source item with original `clientItemId`, original business date, entity, warehouse, type, description, and quantity; persist `executed_at` separately.
- [ ] Step 5: Reuse existing `syncPendingQueue()` and exact server read-back. Never invoke a new stock writer and never stage source while mutation ledger is not COMPLETED. Require the backend's reviewed one-shot resume mode; frontend flags alone must not bypass backend shortage policy.
- [ ] Step 6: If source write is ambiguous, mark SOURCE_PENDING_VERIFY and run read-back; do not resend until identity lookup proves no write was applied.
- [ ] Step 7: Transition to SOURCE_SYNCED only after source read-back and history persistence succeed; then remove source item from active queue.
- [ ] Step 8: Add recovery for app restart, device switch, expired claim, and offline state. If offline, leave task READY_TO_SYNC and retry on next online/app activation.
- [ ] Step 9: Run focused integration tests and existing sync regression suite.

**Acceptance:** After both mutation legs complete, the original daily outgoing transaction resumes automatically and is recorded once; source item disappears only after its own confirmation.

## Task 7: Mutation history and truthful status UI

**Files:**
- Modify: `src/components/MutationHistoryDashboard.jsx`
- Modify: `src/data/mutationHistoryApi.js`
- Modify: `tests/mutation-history.test.mjs`
- Create/modify: `src/components/MutationHistoryDashboard.test.jsx`

- [ ] Step 1: Write failing tests that DRAFT/PENDING/PROCESSING/PARTIAL/RECONCILIATION/COMPLETED are displayed accurately and no user action can mark an unverified mutation EXECUTED.
- [ ] Step 2: Run focused history tests and confirm failure.
- [ ] Step 3: Add task source ID, original outgoing quantity, operator mutation quantity, warehouse, paired codes, execution ID, and source resume state to history display/export.
- [ ] Step 4: Remove `Tandai selesai manual` as an execution-completion action. Retain a separate audited reconciliation flow only if it records evidence and cannot forge read-back.
- [ ] Step 5: Make history update failure visible and recoverable; do not swallow persistence errors.
- [ ] Step 6: Run history UI and Worker route tests.

**Acceptance:** History reflects actual verified state and preserves both quantities independently.

## Task 8: RLS, migration, and authorization review

**Files:**
- Modify: `supabase/migrations/<timestamp>_create_hold_mutation_tasks.sql`
- Create: `supabase/migrations/<timestamp>_hold_mutation_quantity_and_balance_constraints.sql` only if existing draft schema cannot safely represent signed stock snapshots and operator quantity semantics.
- Modify: `src/data/holdMutationTasks.test.js`
- Modify: `tests/mutation-history.test.mjs`

- [ ] Step 1: Test anonymous access denial, authenticated role allowlist (owner/operator/spv), creator/operator read rules, and forbidden mutation of another user's task.
- [ ] Step 2: Test source payload allowlist and ensure access tokens/secrets are never persisted.
- [ ] Step 3: Review existing draft table constraints: `quantity > 0` is suitable, but `source_balance >= 0` and `target_balance >= 0` reject signed stock snapshots. Add a narrow migration to permit signed balances only if actual live-stock values are stored in these fields; keep minimums nonnegative.
- [ ] Step 4: Apply least-privilege RLS/grants. Prefer authenticated user JWT and policies; do not introduce a service-role key into the PWA.
- [ ] Step 5: Run all migration contract and auth tests; inspect generated SQL for rollback/recovery considerations.
- [ ] Step 6: Document migration apply order and manual approval requirement. Do not apply to production without explicit approval.

**Acceptance:** Cross-device task visibility works for authorized warehouse roles only; anonymous access and privilege escalation remain denied.

## Task 9: Full integration, failure injection, and regression

**Files:**
- Modify: `src/data/api.test.js`
- Modify: `src/data/holdMutationTasks.test.js`
- Modify: `src/data/mutationDrafts.test.js`
- Modify: `src/pages/SyncQueuePage.test.jsx`
- Modify: `src/pages/InputPage.test.jsx`
- Modify: `tests/mutation-history.test.mjs`
- Modify: `scripts/test-agent-worker.mjs` only if needed for stable contract assertions.

- [ ] Step 1: Write end-to-end state-machine tests for HOLD → durable task → operator draft → paired queue → both read-backs → mutation COMPLETED → source auto-resume → source read-back → source removed.
- [ ] Step 2: Add failure-injection tests for source/target partial success, ledger update failure, timeout after write, timeout before write, simultaneous retries, stale stock snapshot, missing pair, identity-review conflict, RLS denial, offline resume, two devices, expired claim, one-shot source resume, next-day date preservation, and no HOLD loop.
- [ ] Step 2a: Add backend compatibility regression tests: inspect the active `Code.gs` write path to prove exact `Keterangan` strings survive and protected columns D/E are not overwritten or included in write ranges. Stop the writer integration if this contract cannot be proven.
- [ ] Step 3: Assert the key accounting example: CV 150, PT 2, mutation 50 gives CV 100/PT 52; original PT daily outgoing 50 then gives PT 2. Assert no double reduction and that mutation quantity remains 50 even if original outgoing quantity differs.
- [ ] Step 4: Run `npm run test`.
- [ ] Step 5: Run `npm run test:agent`.
- [ ] Step 6: Run `npm run lint`.
- [ ] Step 7: Run `npm run build`.
- [ ] Step 8: Run targeted Playwright mobile/responsive tests for Mutasi and Sinkronisasi; use mocked backend only and no live stock writes.
- [ ] Step 9: Inspect git diff and confirm no unrelated files, version markers, Worker bindings, PO logic, stock formulas, or credentials changed.

**Acceptance:** Full tests, lint, build, and mocked UI smoke pass; all failure modes preserve transaction identity and never cause duplicate stock movements.

## Task 10: Review, migration approval, preview, and production handoff

**Files:**
- Create: `docs/superpowers/reports/hold-mutation-test-evidence.md`
- Update: relevant spec/plan checkboxes and implementation evidence.

- [ ] Step 1: Produce evidence with commit SHA, test commands/results, migration checksum, and unresolved limitations.
- [ ] Step 2: Request independent code review of state transitions, idempotency, RLS, and stock accounting.
- [ ] Step 3: Open a PR from the feature branch to main; do not merge automatically.
- [ ] Step 4: Deploy only to isolated preview after CI passes and migration is reviewed; verify route/build without real stock writes.
- [ ] Step 5: Request explicit production migration/deploy approval. Do not change Cloudflare Worker settings or retry failed production D1 migrations as part of this feature.
- [ ] Step 6: After separately approved production deployment, perform read-only health/smoke verification and report the actual deployed version. Never claim production behavior from preview evidence.

**Acceptance:** PR is reviewable with complete evidence; production remains unchanged until explicit migration/deploy authorization.

---

## Self-review

- **Spec coverage:** All design sections map to Tasks 1–10: exact pairing, auto task notification, operator quantity/preflight, paired execution/read-back, auto-resume, no double stock movement, durable cross-device state, history, RLS, tests, and deployment gates.
- **Step granularity:** Each task has a failing-test phase, minimal implementation, and focused verification. Production migration/deploy are explicitly separate approval gates.
- **Type consistency:** Repository and pure validation interfaces are defined once above and reused consistently.
- **Review focus coverage:** All five high-risk cases have explicit tests in Tasks 1, 2, 5, 6, and 9.
- **Pair catalog:** A filtered 62-row transcription now exists at `shared/official-mutation-pairs.csv` (50 CV/PT + 12 BBCV/BBPT). It is not yet promoted to runtime mapping until all rows are compared against the current sheet. The 16 CV/WK and 2 CV/MM rows are excluded. No guessed mapping is permitted.
- **Known schema risk:** Existing draft schema requires nonnegative stock balances; if negative stock snapshots are stored there, a narrow additive constraint migration is required. Operator quantity remains positive and independent of stock balances.
- **Identity exception:** CV-0079/PT-0039 (Saos Nasgor Merah, 45gr vs 30gr) and CV-0090/PT-0053 (Sosis Vitalia, 420g vs 480g) remain in the catalog with `IDENTITY_REVIEW`; no mutation is allowed until their specs are confirmed.
- **Auto-resume safety:** source write cycle is one-shot (`max_resume_attempts = 1`), no re-HOLD on negative balance, original business date retained, actual execution timestamp separately recorded. Two mutation legs use separate idempotency keys and forward recovery only.
- **Concurrency safety:** Supabase claim must be atomic compare-and-swap with lock owner, lease expiry, and token; a second device must receive claim conflict.
- **Backend contract gate:** latest Library candidate `Code.gs-6.8.1-PO-ARRIVAL-RECONCILIATION-CANDIDATE.gs` writes only B:C and F:G (D:E protected), but `addTransaction()` and `bulkTransaction()` clamp insufficient outgoing quantity to zero and append HOLD details. Exact descriptions are preserved only when this shortage branch does not alter them. This is a confirmed incompatibility; active production version must be identified, then a narrowly authorized server-side override must be designed and reviewed before any write integration.
- **Runtime limitation:** Durable cross-device coordination is Supabase-backed. Auto-resume executes when an authenticated PWA client is active/online; a closed browser cannot run client JavaScript. On next app activation/online event, the task is recovered and resumed. No claim of always-on server background execution is made.
