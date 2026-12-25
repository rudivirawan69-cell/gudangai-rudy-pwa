# Audit PR #429 — Isolated Test Backend
Date: 2026-12-26
Status: read-only audit completed; implementation/testing blocked pending isolated resources.

## Baseline
- Production reference commit: 7972559f750cd949d6fc47b75e8156b1d15072a8 (merge PR #435).
- PR: #429, title "Fix: manual HOLD and clean automatic bulk sync".
- PR state: open; merged=false; mergeable=false.
- PR head: d013ca8d1ae01a36d7db4ac5ab95475edeaf33eb.
- Branch: fix/manual-hold-clean-bulk-sync-20261224.
- Compare main...PR branch: diverged; 72 commits ahead, 101 behind; merge base 956fcd75ea59d7a1b344d64217dc114cddb968b2.
- PR touches 17 files; no submitted PR reviews; no workflow runs returned for the PR head by commit SHA.
- Combined commit status contains Vercel failures across many linked projects. Status targets resolve to Vercel build-rate-limit/rate-limit pages, not test assertions. Treat as infrastructure blockage, not proof of source correctness.

## Production safety findings
- Main wrangler.jsonc declares production Apps Script endpoints and spreadsheet IDs in top-level vars, with writes enabled. Do not use this configuration to deploy a test worker.
- Its preview vars replace spreadsheet IDs and Apps Script URLs with inert placeholders and disable back writes. This is fail-closed for the configured preview values, but it does not create a separate Apps Script project, test spreadsheet, or dedicated backend. A separately named Worker alone is insufficient.
- The Vercel project gudangai-rudy-pwa (prj_gSlmI9nNHzvtm7x3odNKnd4Bq67W) has a latest deployment in BLOCKED state. Deployment metadata identifies commit ad796102ddf639178967214e1292744f485bd66a on fix/ci-smoke-sync-uiux-regressions-20261225. The project's deployment history also contains multiple BLOCKED deployments.
- Vercel environment metadata shows Supabase integration variables attached to both Preview and Production. Values were not decrypted. Do not assume Vercel Preview is isolated from production data.
- No Vercel project was found by exact repository filter; a project with the expected name exists but must not be used as an isolated backend without separating its integrations and environment variables.
- Code.gs in main resolves SpreadsheetApp.getActiveSpreadsheet() before Script Properties. Therefore an Apps Script project bound to a production spreadsheet will target that bound spreadsheet even if a test property is supplied. Test Apps Script must be a distinct project bound only to a dedicated synthetic spreadsheet; its script properties must contain only test IDs.
- PR #429 changes Code.gs validation and error messaging only. It does not provision a separate Apps Script project, spreadsheet, or test backend.

## PR #429 change summary
- src/pages/InputPage.jsx: outbound stock checks and explicit full-quantity HOLD staging; HOLD removal from cart occurs only after backend response indicates OPEN, readBack.matched=true, and mainSheetWrite=false; clean rows are staged for auto-send.
- src/data/api.js: removes holdSyncPreflight from sync path, adds positive-quantity / no-HOLD-marker gate, changes default bulk chunk from 15 to 25 (hard cap remains 50), adds lease claim/complete/release helpers, removes classifyOnly and commitReadyOnly sync modes.
- src/pages/SyncQueuePage.jsx: changes sync UI and adds manual HOLD recovery from NEEDS_ATTENTION.
- Code.gs: rejects qty <= 0 and HOLD marker in normal transaction notes; stock-race rejection is documented as requiring operator action.
- Added source-contract test file and changed existing contract tests. Source-contract tests alone do not prove Apps Script/Worker/database isolation or real transaction behavior.

## Review blockers / risks to resolve before implementation approval
1. Branch divergence: do not merge PR #429 or rebase the entire branch. Cherry-pick/reimplement only required semantic changes onto a branch based on current main after per-file review.
2. Auto-send lifecycle: verify lease ownership, expiry, completion, release, tab concurrency, offline transitions, and behavior for skipped/error results. Completion must not clear intent for an item that remains unresolved.
3. Input stock snapshot: verify the exact stock entity, freshness/version, duplicate SKU handling, item identity, and cart snapshot race while asynchronous HOLD staging is in flight.
4. HOLD server contract: test idempotency with the same clientItemId, concurrent duplicate requests, read-back ambiguity, stock becoming available between client and backend checks, and proof that no main-sheet write occurred.
5. Bulk transaction: test sequential chunking, idempotency, partial batch results, stock race, and read-back reconciliation. No retry may duplicate a transaction.
6. Mutation isolation: paired CV/PT mutation must remain on its separate path and must not be swept into clean ordinary bulk submission.
7. Apps Script validation: ensure positive-quantity enforcement applies to intended transaction types without rejecting legitimate historical notes unexpectedly; verify endpoint compatibility with existing deployed BACKEND_VERSION.
8. Test coverage: current branch CI has no successful full run on the current PR head. Vercel status is blocked by account rate limits. Do not treat either as a passing test.

## Required isolated architecture
- Dedicated test Worker with a distinct name and test-only Wrangler config. It must not import or inherit production vars, bindings, routes, secrets, KV, D1, queues, or durable-object namespaces.
- Dedicated test Apps Script project, not a copy deployment of the production Apps Script project. Bind it only to a dedicated synthetic Google Spreadsheet. Do not share production Script Properties, triggers, OAuth deployment, or web-app URL.
- Dedicated synthetic spreadsheet populated with fixture stock, fixture transaction tabs, and fixture HOLD/MUTASI ledger. Use no copied live stock or personal/business data.
- Dedicated test Supabase project (or test-only local stub) for mutation/history tests; do not reuse the production Vercel Preview Supabase integration.
- Test-only D1 database and any other stateful bindings. Assert resource identifiers are not production identifiers before starting.
- Runtime fail-closed guard: require APP_ENV=test; require a test backend URL and test spreadsheet identity; reject known production worker, Apps Script URL, spreadsheet IDs, Supabase URL/project, D1 database ID, and production secrets; reject missing or placeholder IDs; writes enabled only to the dedicated test backend.
- Network-level egress policy or mocked adapters must prevent requests to production Apps Script, Spreadsheet, Supabase, and production Worker endpoints. A client-side flag is not an isolation boundary.
- Use deterministic synthetic fixtures and disposable test accounts. Reset only the test resources between runs.

## Required verification gates
A. Static config guard: assert every test binding and endpoint is test-owned; assert all production identifiers/endpoints are absent from the test config and runtime environment.
B. Worker unit/contract tests: API routing, auth, CORS, idempotency, request validation, no-production egress.
C. Apps Script tests: mock SpreadsheetApp and verify all reads/writes resolve only to test spreadsheet; exercise qty=0, negative qty, HOLD marker, stock shortage, idempotency, and read-back.
D. Integration tests against the dedicated test spreadsheet: successful IN/OUT/DAMAGE, insufficient-stock HOLD full quantity, duplicate HOLD request, partial bulk response, stock-race no-write, uncertain read-back, retry, and sequential chunk sizes 25/50.
E. CV/PT mutation tests: ensure paired mutation remains separate and cannot be included in ordinary bulk payloads.
F. PWA tests: Input basket, manual HOLD confirmation, durable outbox handoff, auto-send lease, offline/reload/recovery, multi-tab race, Sync page display, and no false success.
G. Run npm ci, focused tests, npm test, npm run test:agent, npm run lint, npm run build, and Playwright smoke against the test Worker only.
H. Keep branch/PR unmerged and do not deploy production. Only a later explicit operator decision can authorize production rollout.

## Execution record
- Created branch test/pr429-isolated-backend-20261226 from production baseline commit 7972559f750cd949d6fc47b75e8156b1d15072a8.
- No source implementation, production config, production Worker, production Apps Script, production spreadsheet, Supabase production project, or Vercel environment was changed.
- Test Worker/backend/spreadsheet have not been provisioned. No transaction integration test has been run. This report is an audit artifact, not a claim of implementation completion.
