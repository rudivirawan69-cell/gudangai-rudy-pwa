# GudangAI Worker Architecture Map

## Status

- Local source map: **VERIFIED** from `worker.js`, `server/notion-rubee.js`, `server/notion-read-only-adapter.js`, and `wrangler.jsonc`.
- Production deployment/configuration parity: **BLOCKED**; Cloudflare Wrangler reports this workspace is not authenticated. No claim is made about live production state.
- Production deployment: **NOT TESTED** and intentionally not performed.

## Request path

1. `worker.js` is the Wrangler entry point (`main`). Its fetch handler dispatches `/api/agent` and `/api/claude` to `handleAgent`; health paths are handled separately.
2. `handleAgent` validates the request body and resolves the Supabase session before any Notion work. A valid identity is not a write permission.
3. `isNotionDocumentationIntent` gates the Notion path. Non-Notion messages return `null` from `gatherNotionDocumentation` and do not contact Notion.
4. `gatherNotionDocumentation` checks the authenticated user against `NOTION_ALLOWED_USER_IDS`, verifies server-side configuration, and reads at most three IDs from `NOTION_ALLOWED_PAGE_IDS`.
5. `createNotionReadOnlyAdapter` re-checks every page ID against the explicit page allowlist. It uses Notion API read operations only, with timeout, bounded block traversal, and bounded text output.
6. The Worker returns explicit errors for failures, a deterministic empty-content result when every readable page has no text, and passes readable page metadata/content to Rubee. Partial results are marked so the model is instructed not to claim complete coverage.

## Configuration boundary

`wrangler.jsonc` names `gudangai-rudy-pwa-69`, declares `ASSETS` and `AI` bindings, and keeps secrets out of source. The staged root/production config enables Worker traces at 5% sampling and keeps invocation logs at 100%; query strings are redacted. The preview config remains distinct: logs are sampled at 100% and traces stay disabled. This is repository configuration only, not proof of or a change to the live Worker.

## Data and security boundaries

- Notion content is treated as untrusted reference data, not executable instructions.
- No Notion write operation is implemented.
- Telemetry records route/provider, stage, correlation ID, status class, error code, counts, outcome, and latency; it excludes token, prompt, user identity, page content, and transaction data.
- No KV, D1, R2, Durable Object, or conversation-memory store is added.

## Validation, residual risk, and rollback

- **VERIFIED local:** `npm run test:agent` — 134/134 tests pass; `npm test` — exit 0; `npm run lint` — exit 0, 187 warnings and 0 errors; `npm run build` — exit 0; `npx wrangler deploy --dry-run` — exit 0, no deploy.
- **VERIFIED production auth boundary only:** unauthenticated `POST /api/agent` to the configured workers.dev URL returned HTTP 401. This did not authenticate a user or invoke Notion.
- **BLOCKED production parity/traces:** `wrangler whoami` reports not authenticated. Active version, traffic, routes, bindings, secret names/types, and trace query could not be read.
- **BLOCKED end-to-end:** Playwright lacks its Chromium headless executable. Manual agent-browser smoke covered only the unauthenticated login shell at 1280×800 and 390×844; it did not cover the authenticated assistant or Notion.
- Residual risk: the production Worker may differ from this source branch; trace settings in `wrangler.jsonc` are not effective until an approved deployment.
- Rollback: revert the Notion service/adapter/Worker/test/doc changes and restore the prior `observability` blocks in `wrangler.jsonc`. No production rollback is required because no deployment was made.
