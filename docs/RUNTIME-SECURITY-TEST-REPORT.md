# Runtime Security Test Report

## Summary

Audit implementation/test commit SHA: `4d59ac45095b3e17c050b1aeb3b2dbf0a09d1ad8`; draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/351.

PR check snapshot: **BLOCKED** — Vercel deployment checks failed with the platform build-rate limit (retry in 24 hours); Supabase Preview skipped. No successful deployment is evidenced.

- Notion authorization and bounded read path: **VERIFIED** at source level; local test results are recorded after execution below.
- Live production security acceptance: **BLOCKED** because the Cloudflare API token was not available to this sandbox process and no authorized Supabase test identity was available. Secret values remain write-only and were not read, printed, or stored.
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
| Live token, live allowlists, and production route verified | **BLOCKED** | Cloudflare API token unavailable to this sandbox; secret values are intentionally unreadable. |

## Test command results

- `npm run test:agent` — **VERIFIED**, exit 0; 135 passed, 0 failed. Includes Notion auth/allowlist/read/error fixtures, empty-readable-plus-failed-page regression, Anthropic fallback fixtures, and Worker authentication/routing checks.
- `npm test` — **VERIFIED**, exit 0. The test command ran the repository's PWA, Vitest, and data/guard suites.
- `npm run lint` — **VERIFIED**, exit 0; 187 warnings and 0 errors (warnings are outside the touched server/test/config/docs files).
- `npm run build` — **VERIFIED**, exit 0; Vite production build completed. Generated build output is excluded from the patch.
- `npm audit --json` — **FAILED**, exit 1, 6 dependency findings (1 moderate, 3 high, 2 critical; reported package graph includes build/test dependencies such as Vite/Vitest). `npm audit --omit=dev --json` — **VERIFIED**, exit 0, zero production dependency findings. No dependency versions were changed as this audit is scoped to Worker/Notion and no safe minimal dependency remediation was established.
- `npm run test:e2e` — **BLOCKED**, exit 1. Initial attempt lacked the Chromium executable; `npx playwright install chromium` completed, but retry could not launch Chromium because system library `libnspr4.so` is missing. The E2E spec did not execute. Responsive contract tests did pass within `npm test`; no authenticated assistant/Notion browser flow was verified.
- Manual `agent-browser` public sign-in-shell smoke — **NOT TESTED** in this execution. A prior checked-in report records a smoke at 1280×800 and 390×844; it did not test authenticated assistant or Notion.
- `npx wrangler deploy --dry-run` — **VERIFIED**, exit 0 for local config/bundle validation only; no production configuration was queried and no deployment occurred.
- Production unauthenticated `POST /api/agent` — **VERIFIED**, exit 0 from the probe command; HTTP 401. This proves only unauthenticated rejection, not authenticated routing or Notion integration.
- Cloudflare API configuration inspection — **BLOCKED**: `CLOUDFLARE_API_TOKEN` was listed as a project variable name but was not available in the sandbox process; `/vercel/share/.env.project` was absent. No production version/configuration or trace query was retrieved.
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

## Issue #343 fail-closed execution update — 2026-12-15

### Implemented on isolated branch
- Removed `getMutationRecommendations` and `getPendingAgentDrafts` from executable Worker read action declarations.
- Removed mutation recommendation intent routing from Rubee's live-action registry.
- Added explicit HTTP 501 responses for unsupported mutation/draft actions before Apps Script access.
- Restricted `getAgentKnowledge` to the only verified Apps Script mode, `manifest`; `context` and `mutasi` fail closed.
- Removed assistant initialization's unsupported context-mode request.
- Removed automatic mutation scan, local/demo stock fallback, and automatic/manual draft staging calls from the assistant UI.
- Added regression tests for mutation intent, direct read actions, Front draft read/write actions, and absence of UI staging calls.

### Validation state at commit creation
- **PENDING CI:** focused agent tests, full regression suite, lint, production build, security checks, and browser smoke tests must be confirmed from GitHub Actions for this branch.
- **NOT TESTED:** live Notion token validation, approved-user/page success, unauthorized-user/page denial against production, Cloudflare trace receipt, and live Anthropic invocation.
- **BLOCKED:** Cloudflare production configuration inventory and version/traffic read-back; no authorized Cloudflare account API tool is available in this execution context.
- **NOT IMPLEMENTED:** Gemini adapter; repository search found no runtime use of `GEMINI_API_KEY` or `GEMINI-API-KEY`.
- **VERIFIED FROM EXISTING SOURCE/TESTS, NOT LIVE:** Anthropic fallback has sanitized handling and test fixtures; `claude-sonnet-5-5` is retained because the official model reference was already verified in the issue discussion. Live provider invocation remains blocked without an authorized key.

### Additional Issue #343 controls
- Notion responses now return a correlation ID to the caller and attach it to the `notionSearch` data source. Partial page failure is summarized by a boolean and failure count; only sanitized failure codes/status classes are passed to the model context.
- Notion HTTP 403 now reports `NOTION_CAPABILITY_MISSING`, distinct from HTTP 404 `NOTION_PAGE_NOT_ACCESSIBLE`; HTTP 401 remains `NOTION_AUTH_INVALID`. Regression tests cover these provider distinctions.
- `/api/front` also rejects non-manifest `getAgentKnowledge` requests, closing the second gateway path in addition to `/api/data`.
- Regression tests assert the correlation ID is present for successful, denied, and unconfigured Notion paths. CI must still confirm these tests execute and pass.

### Safety
No production secrets or variables were read, printed, changed, or migrated. No Supabase schema/Auth/RLS, Apps Script, spreadsheet, stock/PO transaction, SyncQueue, `BACKEND_VERSION`, or production Worker setting was changed. No production deploy or merge was performed.

### Rollback
Revert this isolated PR's Worker, assistant UI, skill registry, test, and documentation commits. No data migration or production rollback is required because production was not changed.
