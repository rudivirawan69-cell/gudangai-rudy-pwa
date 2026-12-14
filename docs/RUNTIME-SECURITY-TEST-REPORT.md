# Runtime Security Test Report

## Summary

- Notion authorization and bounded read path: **VERIFIED** at source level; local test results are recorded after execution below.
- Live production security acceptance: **BLOCKED** by absent Cloudflare CLI authentication, unreadable write-only secret values, and unavailable official Supabase test identity.
- Production deploy: **NOT TESTED**; intentionally not run.
- Change scope excludes auth/schema changes, warehouse writes, Apps Script, spreadsheet formulas, stock/PO/sync transactions, and additional persistence services.

## Controls checked

| Control | Status | Source / check |
|---|---|---|
| Supabase identity precedes Notion access | **VERIFIED** | `worker.js` `handleAgent` resolves the session before retrieval. |
| User allowlist before provider fetch | **VERIFIED** | `server/notion-rubee.js`; integration test counts fetches. |
| Page allowlist before provider fetch | **VERIFIED** | Adapter `requireAllowedPage`; adapter test counts fetches. |
| No Notion writes | **VERIFIED** | `NOTION_READ_ONLY_CONTRACT`; only search/read operations exist. |
| Bounded pages, blocks, traversal, and content | **VERIFIED** | Three-page cap, adapter budgets, and Rubee context budget. |
| Provider responses sanitized | **VERIFIED** | Stable errors; response bodies and credentials are not echoed. |
| Partial/all-page failure not represented as success-empty | **VERIFIED** after test execution | Integration regression tests. |
| Logs exclude bearer, prompt, page text, user IDs, and transaction data | **VERIFIED** by implementation review | Structured event contains route/provider/correlation/stage/outcome/status class/code/counts/latency only. |
| Trace sampling and query redaction in checked-in config | **VERIFIED** in source config | `wrangler.jsonc`; production activation remains **BLOCKED** until deployment and trace lookup. |
| Live token, live allowlists, and production route verified | **BLOCKED** | Wrangler authentication unavailable; secret values are intentionally unreadable. |

## Test command results

- `npm run test:agent` — **VERIFIED**, exit 0; 134 passed, 0 failed. Includes Notion auth/allowlist/read/error fixtures and Worker authentication/routing checks.
- `npm test` — **VERIFIED**, exit 0. The test command ran the repository's PWA, Vitest, and data/guard suites.
- `npm run lint` — **VERIFIED**, exit 0; 187 warnings and 0 errors (warnings are outside the touched server/test/config/docs files).
- `npm run build` — **VERIFIED**, exit 0; Vite production build completed. Generated build output is excluded from the patch.
- `npm run test:e2e` — **BLOCKED**, exit 1 before test execution because the Playwright Chromium headless executable is missing. No browser was installed.
- Manual `agent-browser` public sign-in-shell smoke — **VERIFIED** at 1280×800 and 390×844; document width equals viewport width at mobile. This does not test the authenticated assistant or Notion.
- `npx wrangler deploy --dry-run` — **VERIFIED**, exit 0; configuration/package check only.
- Production unauthenticated `POST /api/agent` — **VERIFIED**, HTTP 401; no authenticated or Notion request was made.
- `npx wrangler whoami` — **BLOCKED**, Wrangler reports this workspace is not authenticated. Production configuration/version and trace query were not inspected.
- Anthropic model string `claude-sonnet-5-5` is retained and appears in Anthropic's official model documentation: https://docs.anthropic.com/en/docs/about-claude/models. Local fixtures cover success/error/timeout/invalid-response handling; live Anthropic invocation remains **BLOCKED** because the API key is not available to this workspace.
- Gemini provider implementation/live invocation — **NOT IMPLEMENTED**. Repository runtime search found no Gemini adapter/use; the Cloudflare secret binding itself was not inspectable without Wrangler authentication.
- Live Notion `GET /v1/users/me`, allowlisted page read, and production trace capture — **BLOCKED**; no secret was retrieved or printed.
- No dedicated `test:security` package script exists; relevant authorization, fail-closed, and secret-redaction tests ran within `test:agent` and `npm test`.
- Commit SHA / PR link: recorded in the pull request and final execution summary after GitHub publication.

## Risks and limitations

- Notion 404 does not reveal whether a page is unshared, deleted, or has an invalid ID; the code reports the combined inaccessible-resource condition.
- 5% head sampling can omit any individual request. A trace must be confirmed by correlation ID after a real request; source configuration alone is not evidence.
- Cloudflare production config and current active deployment were not readable in this execution.

## Rollback

Revert the isolated PR commit to restore prior adapter, Rubee result mapping, telemetry, tests, docs, and Wrangler observability config. Since no production deployment or schema/data mutation occurred, no production rollback or data restoration is needed.
