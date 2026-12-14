# Notion Live Acceptance Record

## Decision

Overall live production acceptance: **BLOCKED**. This workspace has no authenticated Cloudflare Wrangler session, no recoverable Worker secret value, and no authorized Supabase test session for the Worker endpoint. No mock/local test is represented as production evidence. One unauthenticated production `POST /api/agent` probe returned HTTP 401; no authenticated production request, Notion API read, or deployment was performed.

## Configuration evidence

- Repository Worker name: `gudangai-rudy-pwa-69` in `wrangler.jsonc` — **VERIFIED locally**.
- Cloudflare production version, traffic allocation, routes, bindings, variables, secret names, and production-vs-preview parity: **BLOCKED** in this execution; CLI authentication check returned “You are not authenticated.”
- Secret values are write-only and were not read, printed, or stored.
- `NOTION_API_KEY`, `NOTION_ALLOWED_PAGE_IDS`, and `NOTION_ALLOWED_USER_IDS` remain unchanged in type/value; no secret migration was attempted.
- Source-level Notion feature and allowlist flow: **VERIFIED** from checked-in code. This is not proof that the live Worker has those changes.

## Acceptance test matrix

| Acceptance test | Status | Evidence / limitation |
|---|---|---|
| `GET https://api.notion.com/v1/users/me` using Worker secret | **BLOCKED** | Worker secret cannot be read by design; no authenticated Cloudflare API session available to execute inside the Worker. |
| Read an allowlisted production hub page | **BLOCKED** | Requires production invocation with authorized Supabase session and actual deployed code. |
| Allowed Supabase user | **NOT TESTED** live | Local integration test covers configured allowed-user flow; no real session supplied. |
| Disallowed user rejected before network | **VERIFIED** locally | Integration test asserts zero fetch calls. Production live test remains blocked. |
| Non-allowlisted page rejected before fetch | **VERIFIED** locally | Adapter test asserts zero fetch calls. Production live test remains blocked. |
| Invalid token maps to `NOTION_AUTH_INVALID` | **VERIFIED** with local HTTP fixture; production secret test **BLOCKED** | Fixture is not production evidence. |
| Unshared page behavior | **NOT TESTED** live | Notion 403/404 semantics are ambiguous; code reports inaccessible resource without claiming a 404 cause. |
| Non-Notion prompt avoids Notion API | **VERIFIED** locally | Integration test asserts `null` and zero fetch calls. |
| Notion outage leaves unrelated warehouse/login flows available | **NOT TESTED** end-to-end | Handler fails only the Notion request path in source; full production behavior requires live acceptance. |
| Trace appears for a real production request | **BLOCKED** | No authenticated Cloudflare session and no production request. Source config sampling is not trace evidence. |

## Safe operator steps still required

1. Authenticate Cloudflare CLI for the project team and inspect the production Worker/version/config before any release.
2. Use the Worker itself to perform `GET /v1/users/me` with its existing server-side token; do not export or print the token. Record only status/code and correlation ID.
3. Sign in through the official application flow as an allowlisted test user; invoke an allowlisted hub query and capture sanitized status, page count, trace ID, and latency.
4. Repeat with a non-allowlisted test identity and a non-allowlisted page. Confirm no Notion provider call occurs for local denies.
5. Verify unrelated health/stock/PO/sync paths with their existing safe test procedures.
6. Query Cloudflare traces for the correlation ID after the request. Sampling is 5%, so absence of a trace for one request is not proof of failure; use repeated controlled requests without raising sampling to 100%.

## Local verification evidence

- `npm run test:agent`: **VERIFIED**, 134 passed / 0 failed. The adapter and Rubee suites include safe fixtures for 401, 403/404, 429, provider 5xx, timeout, malformed JSON, authorized/unauthorized users, denied pages, partial/all-page failure, empty content, and non-Notion zero-fetch behavior.
- `npm test`: **VERIFIED**, exit 0. `npm run lint`: **VERIFIED**, exit 0 (187 warnings, 0 errors). `npm run build`: **VERIFIED**, exit 0. `npx wrangler deploy --dry-run`: **VERIFIED**, exit 0; this is a local packaging/config check, not a deployment.
- Production unauthenticated `POST /api/agent` returned HTTP 401. It verifies only the fail-closed auth boundary; it did not use a Supabase identity or invoke Notion.
- `npm run test:e2e`: **BLOCKED** because Playwright's Chromium headless executable is not installed. The manual browser smoke was limited to the public sign-in shell and is not evidence of authenticated Notion behavior.

## Residual risk and rollback

Production version/config parity, real Notion token validity, allowlisted page read, unshared page behavior, authenticated authorized/unauthorized identities, and a trace lookup remain **BLOCKED**. No production deploy, secret rotation, allowlist migration, or Notion API call was made. After an approved review, rollback by reverting this PR; no schema/data migration or production state change requires reversal.
