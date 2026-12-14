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
