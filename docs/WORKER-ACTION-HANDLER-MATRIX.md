# Worker Action / Handler Matrix

## Status and evidence scope

Audit implementation/test commit SHA: `4d59ac45095b3e17c050b1aeb3b2dbf0a09d1ad8`; draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/351.

PR check snapshot: **BLOCKED** — Vercel deployment checks failed with the platform build-rate limit (retry in 24 hours); Supabase Preview skipped. No successful deployment is evidenced.

- **VERIFIED (source):** this matrix maps the current checked-in `worker.js` dispatcher and named handlers; references below are source paths and line ranges on the audit branch.
- **VERIFIED (local test coverage):** `scripts/test-agent-worker.mjs` and the Notion suites exercise representative routing, authorization, allowlist, and provider-error paths. Exact current run results are reported in the audit execution summary and CI/PR checks.
- **BLOCKED (production):** Cloudflare credentials were not available to this execution, so deployed route parity, active Worker version, and production bindings are not independently verified. `wrangler.jsonc` is repository config, not live evidence.

## Dispatcher and route matrix

| Route / condition | Source handler | Method / guard | Effects and response behavior | Evidence status |
|---|---|---|---|---|
| All requests with disallowed `Origin` | `fetch` dispatcher | CORS origin checked before routing | Rejects with `ORIGIN_NOT_ALLOWED` / 403 | **VERIFIED (source)** `worker.js:942-952`; test at `scripts/test-agent-worker.mjs` origin tests |
| `OPTIONS` | `fetch` dispatcher | Checks origin, then returns preflight success | No application/provider handler called | **VERIFIED (source)** `worker.js:949-952`; preflight test in agent suite |
| `GET`/`HEAD /assets/*` | `fetch` dispatcher | Asset path check | Calls `ASSETS.fetch`; missing/non-HTML guard response becomes non-cacheable 404 | **VERIFIED (source)** `worker.js:953-969`; asset tests in agent suite |
| `GET /api/agent/health`, `GET /api/health` | `fetch` dispatcher | GET only; no session check in this route | Reports configuration booleans and model metadata, not proof of provider or Notion success | **VERIFIED (source)** `worker.js:970-984`; **BLOCKED (production config)** |
| `GET /api/getStatusPO` | `handleStatusPO` | GET dispatcher; Supabase session; paired/valid period parameters | Read-only spreadsheet `getStatusPO`, validates source shape and formats period response | **VERIFIED (source)** `worker.js:126-180,985-988`; tests in agent suite |
| `GET /api/getPOTerlambat` | `handleStatusPO` | Same session and period validation | Same read, then filters unfinished overdue items | **VERIFIED (source)** `worker.js:171-180,985-988`; tests in agent suite |
| `/api/front` | `handleFrontApi` | Supabase session; method/payload/action allowlists; explicit writer allowlist for write actions | Front spreadsheet read/write gateway according to existing action sets; upstream errors are mapped to safe route errors | **VERIFIED (source)** `worker.js:860-940,989`; tests in `scripts/test-agent-worker.mjs`; production effect **BLOCKED** |
| `/api/back` | `handleBackApi` | Supabase session; configured backend; GET read action allowlist or POST `submitTransaction` validation and `GUDANGAI_BACK_WRITES_ENABLED` gate | Calls configured Back Apps Script API; secret fields are redacted from response; write flow remains existing production code | **VERIFIED (source)** `worker.js:265-380,990`; targeted tests in agent suite; production effect **BLOCKED** |
| `POST /api/data` | `handleReadOnlyData` | POST only; Supabase session; `READ_ONLY_ACTIONS` allowlist | Calls read-only Sheets gateway; strips caller-supplied secret/authorization fields | **VERIFIED (source)** `worker.js:850-858,991-994`; tests in agent suite |
| `POST /api/agent`, `POST /api/claude` | `handleAgent` | POST only; validates Supabase session before agent action; bounded message/history | Rubee pipeline; Notion retrieval only for recognized documentation intent and allowed identity/page; AI fallback chain on other prompts | **VERIFIED (source)** `worker.js:631-849,995-998`; local auth, Notion, and Anthropic tests |
| `GET /api/sync-all` | `handleSyncAll` | GET only; Supabase session; configured Sheets gateway | Parallel read-only dashboard/stock/PO/metrics sources; returns partial successes, 502 only when all fail | **VERIFIED (source)** `worker.js:182-222,999-1002`; local sync tests |
| Other paths | `fetch` dispatcher | No API-specific guard in this branch | Falls through to `ASSETS.fetch(request)` (including SPA handling configured in Wrangler) | **VERIFIED (source)** `worker.js:1003`; production routing **BLOCKED** |
| Wrong method for method-gated routes | `fetch` dispatcher | Route-specific method check | JSON 405; no target handler call | **VERIFIED (source)** `worker.js:970-1002`; route tests where present |

## Notion path within `handleAgent`

| Stage | Implementation and guard | Provider/network behavior | Result / status |
|---|---|---|---|
| Session identity | `verifySupabaseAccessToken` before message processing (`worker.js:689-713,741-748`) | Supabase `/auth/v1/user`; Notion is not called on invalid session | `AUTH_REQUIRED`, `INVALID_SESSION`, or auth-provider failure |
| Intent gate | `isNotionDocumentationIntent` (`server/notion-rubee.js`) | Non-Notion intent returns `null`; no Notion call | Existing normal agent data/provider route continues |
| User allowlist | `gatherNotionDocumentation` | Authenticated Supabase user ID must match `NOTION_ALLOWED_USER_IDS`; deny occurs before Notion network call | `NOTION_USER_FORBIDDEN` / 403 |
| Runtime configuration | Same function | Requires server-side `NOTION_API_KEY` and at least one valid configured page ID | `NOTION_NOT_CONFIGURED` / 503 |
| Page allowlist | adapter `requireAllowedPage` | Canonical page ID must match configured IDs before fetch | `NOTION_PAGE_NOT_ALLOWLISTED` / 403 |
| Read page metadata and blocks | adapter `getPage`, `readBlockChildren` | GET `/v1/pages/{id}` and `/v1/blocks/{id}/children`; bounds page count, block count/depth, timeout, and text | Page ID, title, source, retrieved time, bounded content, and truncation indicator |
| Rubee response | `worker.js:776-799` and live-data formatter | Readable Notion context only; content is untrusted reference material | Read failure returns `success:false`; empty readable content is explicitly marked `NOTION_EMPTY_CONTENT`; it is not used to conceal failed reads |
| Observability | `worker.js:768-787` | Structured intent/result events include route/provider/correlation/stage/outcome/status class/code/counts/latency; no prompt, token, user ID, page content | Source-level logging **VERIFIED**; production log/trace receipt **BLOCKED** |

## Notion error mapping (source-level)

| Upstream/local condition | Code | Adapter/Worker status | Interpretation |
|---|---|---:|---|
| Notion HTTP 401 | `NOTION_AUTH_INVALID` | 502 | Credential rejected; distinct from page access errors |
| Notion HTTP 403 | `NOTION_PAGE_NOT_ACCESSIBLE` | 502 | Resource access denied/inaccessible |
| Notion HTTP 404 | `NOTION_PAGE_NOT_ACCESSIBLE` | 404 | Missing/inaccessible resource; Notion does not disclose whether unshared, deleted, or invalid ID |
| Page ID denied before request | `NOTION_PAGE_NOT_ALLOWLISTED` | 403 | Local allowlist denial; zero provider call |
| Supabase identity denied before request | `NOTION_USER_FORBIDDEN` | 403 | Local user allowlist denial; zero provider call |
| Notion HTTP 429 | `NOTION_RATE_LIMITED` | 503 | Provider rate limit |
| Abort timeout | `NOTION_TIMEOUT` | 504 | Request exceeded adapter timeout |
| Network/5xx/malformed response/other provider failure | `NOTION_PROVIDER_ERROR` | 502 | Sanitized provider failure |
| Page read succeeded but returned no text | `NOTION_EMPTY_CONTENT` | successful read marked explicitly | Empty is distinct from page-fetch failure |

## Anthropic fallback test design review

`runAnthropic` is private in `worker.js`; it is not exported. It uses the Messages API endpoint, `x-api-key`, `anthropic-version: 2023-06-01`, a 25-second `AbortController` timeout, explicit `AbortError` mapping, and stable handling for 401, 404, 429, other non-2xx, malformed JSON/shape, and empty text. `scripts/test-agent-worker.mjs` already tests this through the public `/api/agent` route, including success, disabled fallback, auth/model/rate-limit/provider errors, malformed JSON, and timeout. Thus a Vitest-only direct unit suite or export is **NOT NEEDED** by the verified current implementation; adding an export solely for tests would expand the production module surface without adding untested behavior. This is local fixture evidence only; Anthropic live API invocation remains **BLOCKED / NOT TESTED** without an authorized provider credential.

## Initial condition, changes, tests, risks, and rollback

- Initial condition: the repo already had Notion routing, auth, and provider-level tests, but a mixed outcome where every readable allowlisted page was empty while another configured page failed could be returned as successful `NOTION_EMPTY_CONTENT`.
- Change included: `server/notion-rubee.js` now returns the first explicit failure when all successful page reads are empty and at least one configured page failed; `tests/notion-rubee.test.mjs` locks this down. This preserves true successful-empty behavior only when there was no failed page. The handler matrix was expanded from Notion-only rows to all current dispatcher endpoints based on `worker.js`.
- Test evidence: `npm run test:agent` — **VERIFIED**, 135 passed / 0 failed; `npm test` — **VERIFIED**, exit 0; `npm run lint` — **VERIFIED**, exit 0 with existing warnings; `npm run build` — **VERIFIED**, exit 0. Playwright smoke — **BLOCKED**, exit 1: after Chromium was installed, launch failed because system library `libnspr4.so` is unavailable; the test did not execute. Production config/live acceptance — **BLOCKED**. `npm audit --omit=dev --no-package-lock --audit-level=moderate` — **VERIFIED**, exit 0, 0 production dependency vulnerabilities.
- Notion adapter exposes read-only `search`/`getPage`; no Notion write is implemented. Warehouse/Back routes are mapped for auditing but are not part of the functional code change.
- Production configuration, active version/deployment ID, traffic allocation, routes/bindings, production Notion read, actual trace receipt, and provider live invocations are **BLOCKED** until authorized credentials and test identities are available.
- A Notion 404 cannot distinguish unshared, deleted, and invalid page IDs. Do not report it as a confirmed share failure.
- Residual risk: production routing/version parity, actual Notion credentials/content, and trace ingestion are not confirmed; Notion 404 remains ambiguous; Playwright smoke did not execute because the sandbox lacks `libnspr4.so`. No package manifest or lockfile changed; `npm install --no-package-lock` affected sandbox-only `node_modules`. That install reported 3 vulnerabilities across the full dependency tree (1 moderate, 2 critical); production-only audit found 0.
- Rollback: revert the isolated PR changes to `server/notion-rubee.js`, `tests/notion-rubee.test.mjs`, and the audit documents. No production deployment, schema migration, secret change, or warehouse data mutation occurred.

## Issue #343 — unimplemented actions fail closed (2026-12-15)

| Action | Source handler evidence | Worker behavior on this branch | Status |
|---|---|---|---|
| `getAgentKnowledge` mode `manifest` | Root `Code.gs` implements the dynamic sheet manifest and returns canonical `sourceReadAt`. | Worker validates title, sheet list/count, unique names, and timestamp. | **SOURCE VERIFIED / READ-ONLY** |
| `getAgentKnowledge` modes `context` / `overview` / `summary` | Root `Code.gs:getAgentContextOverview_` returns architecture, stock summary, 7-day movement, and PO context; wrapper adds `sourceReadAt`. | Worker accepts the aliases, validates required context fields and canonical timestamp, and normalizes the returned mode to `context`. | **SOURCE VERIFIED / READ-ONLY** |
| `getAgentKnowledge` modes `mutasi` / `mutation` | Root `Code.gs:getMutationRecommendations_` returns read-only paired/HOLD recommendations; wrapper adds `sourceReadAt`. The payload does not currently include its own `mode` field. | Worker validates `readOnly:true`, recommendation array/count, and timestamp; normalizes mode to `mutasi`. | **SOURCE VERIFIED / READ-ONLY** |
| `getMutationRecommendations` direct action | The underlying recommendation function is private to the `getAgentKnowledge` knowledge handler; no separate public action contract is enabled. | Remains blocked by `BLOCKED_AGENT_ACTIONS`; no direct action allowlist is added. | **BLOCKED / FAIL-CLOSED** |
| `getPendingAgentDrafts` | No public Worker action/persistence contract is enabled for this direct action. | Remains blocked by `BLOCKED_AGENT_ACTIONS`. | **BLOCKED / FAIL-CLOSED** |
| `stageAgentDraft` / `resolveAgentDraft` | No public Worker action contract is enabled for these direct actions. | Remain blocked by `BLOCKED_AGENT_ACTIONS`; no Agent path stages or resolves these drafts. | **BLOCKED / FAIL-CLOSED** |

The PWA assistant's automatic draft scan and local fallback staging path are removed. No agent path may turn a recommendation into a warehouse transaction. Re-enable only after the Apps Script/Worker persistence owner, operator authorization, duplicate protection, approval state machine, read-back, and regression suite are reviewed.


## Transaction Engine Shadow Mode — PR #384 (2026-12-18)

| Route | Method / guard | Source behavior | Side effects | Evidence |
|---|---|---|---|---|
| `POST /api/transaction-shadow/evaluate` | POST only; Supabase session; bounded JSON; D1 binding required | Validates only `BARANG_KELUAR`; calls `callSheetsRead(env, 'getStockByCode', ...)`; classifies `SUFFICIENT`, `SHORTAGE`, or `UNVERIFIABLE` | Inserts one append-only row into `transaction_shadow_events`; no stock, PO, mutation-history, or browser outbox write | Source added on PR #384; runtime/CI verification pending |

**Safety contract**
- The route is separate from `/api/front`, `/api/back`, `/api/data`, and `/api/mutation-history`.
- No calls to `addTransaction`, `bulkTransaction`, `syncTransaction`, `writePurchaseOrder_`, or `recordPOArrival`.
- Idempotency is scoped to `user_id + request_id`; same payload returns the original event; different payload returns HTTP 409.
- D1 migration `0002_transaction_shadow_events.sql` creates a unique key and UPDATE/DELETE rejection triggers.
- `getStockByCode` is read-only with respect to stock sheets but may invalidate/rebuild Apps Script CacheService master-map cache if its cached row pointer is stale. This is a non-stock side effect and is documented; Shadow does not call transaction status/read-back actions that can update the idempotency ledger.
- The route is not wired into existing transaction submission; it cannot block or change legacy transaction execution.
- D1 migration has not been applied to production. The route is not deployed or merged.
