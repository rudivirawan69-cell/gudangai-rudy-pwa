# GudangAI Worker Architecture Map

## Status

Audit implementation/test commit SHA: `4d59ac45095b3e17c050b1aeb3b2dbf0a09d1ad8`; draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/351.

PR check snapshot: **BLOCKED** — Vercel deployment checks failed with the platform build-rate limit (retry in 24 hours); Supabase Preview skipped. No successful deployment is evidenced.

- Local source map: **VERIFIED** from `worker.js`, `server/notion-rubee.js`, `server/notion-read-only-adapter.js`, and `wrangler.jsonc`.
- Production deployment/configuration parity: **BLOCKED**; the Cloudflare API token was not available to the execution environment (project env file absent), and no Cloudflare-specific inspection tool was available. No claim is made about live production state.
- Production deployment: **NOT TESTED** and intentionally not performed.

## Request path

1. `worker.js` is the Wrangler entry point (`main`). Its fetch handler dispatches `/api/agent` and `/api/claude` to `handleAgent`; health paths are handled separately.
2. `handleAgent` validates the request body and resolves the Supabase session before any Notion work. A valid identity is not a write permission.
3. `isNotionDocumentationIntent` gates the Notion path. Non-Notion messages return `null` from `gatherNotionDocumentation` and do not contact Notion.
4. `gatherNotionDocumentation` checks the authenticated user against `NOTION_ALLOWED_USER_IDS`, verifies server-side configuration, and reads at most three IDs from `NOTION_ALLOWED_PAGE_IDS`.
5. `createNotionReadOnlyAdapter` re-checks every page ID against the explicit page allowlist. It uses Notion API read operations only, with timeout, bounded block traversal, and bounded text output.
6. The Worker returns explicit errors for failures and passes readable page metadata/content to Rubee. Empty content is reported as `NOTION_EMPTY_CONTENT` only when all configured page reads succeeded; if no page has usable text and any page read failed, the request remains a failure. Partial results with usable content are marked so the model is instructed not to claim complete coverage.

## Configuration boundary

`wrangler.jsonc` names `gudangai-rudy-pwa-69`, declares `ASSETS` and `AI` bindings, and keeps secrets out of source. The staged root/production config enables Worker traces at 5% sampling and keeps invocation logs at 100%; query strings are redacted. The preview config remains distinct: logs are sampled at 100% and traces stay disabled. This is repository configuration only, not proof of or a change to the live Worker.

## Data and security boundaries

- Notion content is treated as untrusted reference data, not executable instructions.
- No Notion write operation is implemented.
- Telemetry records route/provider, stage, correlation ID, status class, error code, counts, outcome, and latency; it excludes token, prompt, user identity, page content, and transaction data.
- No KV, D1, R2, Durable Object, or conversation-memory store is added.

## Validation, residual risk, and rollback

- **VERIFIED local:** `npm run test:agent` — **VERIFIED**, 135/135 pass, 0 fail; `npm test` — **VERIFIED**, exit 0 (40 Vitest files / 205 tests and 26 Node tests, plus 6 PWA assertions); `npm run lint` — **VERIFIED**, exit 0 with existing warnings; `npm run build` — **VERIFIED**, exit 0; `npm run test:e2e` — **BLOCKED**, exit 1: Chromium installation completed, but launch failed because system library `libnspr4.so` is missing; the spec did not execute; `npx wrangler deploy --dry-run` was not run in this execution.
- **Previously documented production auth boundary:** an earlier checked-in audit records unauthenticated `POST /api/agent` returning HTTP 401. This was not repeated in this execution; no authenticated user or Notion call is evidenced here.
- **BLOCKED production parity/traces:** the Cloudflare API token was unavailable to this execution. Active version, traffic, routes, bindings, secret names/types, and trace query could not be read.
- **FAILED end-to-end:** Chromium installed, but the Playwright worker failed to load because `node_modules/playwright/lib/common/index.js` could not resolve `../globals`. No browser smoke ran in this execution.
- Residual risk: the production Worker may differ from this source branch; trace settings in `wrangler.jsonc` are not effective until an approved deployment.
- Rollback: revert the Notion service/adapter/Worker/test/doc changes and restore the prior `observability` blocks in `wrangler.jsonc`. No production rollback is required because no deployment was made.

## Issue #343 reconciliation — 2026-12-15

### Verified source path
- `POST /api/agent` and `POST /api/claude` enter `handleAgent`; Supabase identity is resolved by `verifySupabaseAccessToken` before intent routing.
- Notion retrieval is intent-gated in `gatherNotionDocumentation`. The user allowlist is checked before provider access; page IDs are normalized and checked against the explicit page allowlist before page/block reads. Provider diagnostics distinguish invalid token (401), missing read-content capability (403), and missing/unshared page (404).
- Notion API calls remain server-side and read-only. The adapter bounds query length, page count, block count/depth, timeout, and output size.
- Notion outcomes are mapped to stable sanitized codes. Worker structured events include route/provider/correlation/stage/outcome/status class/code/counts/latency, not prompts, page text, user IDs, or credentials. The same correlation ID is returned to the caller for successful, empty, denied, provider-error, and AI-fallback outcomes.
- `Code.gs:getAgentKnowledge` currently returns `mode: "manifest"` only. It does not implement context/mutasi modes or the draft recommendation/persistence handlers.

### Fail-closed correction
- Rubee's operational mutation intent now returns `AGENT_MUTATION_NOT_IMPLEMENTED` (HTTP 501) before Sheets or AI provider calls.
- `/api/data` rejects `getMutationRecommendations` and non-manifest `getAgentKnowledge` requests before Apps Script access.
- `/api/front` rejects `getPendingAgentDrafts`, `stageAgentDraft`, and `resolveAgentDraft` before Apps Script access.
- PWA assistant no longer auto-scans and stages mutation drafts, no longer uses local/demo stock fallback to synthesize drafts, and no longer requests unsupported context mode during initialization.
- These actions remain disabled until a real handler, persistence owner, authorization model, idempotency behavior, and end-to-end tests are proven.

### Production boundary
Source and branch changes are not proof of production activation. Cloudflare account configuration, active version/traffic, runtime secrets, production Notion access, and trace ingestion remain **BLOCKED / UNVERIFIED** without authorized Cloudflare account access. No production deploy or secret/configuration mutation was performed.
