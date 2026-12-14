# Notion Live Acceptance Record

## Decision

Audit implementation/test commit SHA: `4d59ac45095b3e17c050b1aeb3b2dbf0a09d1ad8`; draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/351.

PR check snapshot: **BLOCKED** — Vercel deployment checks failed with the platform build-rate limit (retry in 24 hours); Supabase Preview skipped. No successful deployment is evidenced.

Overall live production acceptance: **BLOCKED**. `CLOUDFLARE_API_TOKEN` was not available to the sandbox process and `/vercel/share/.env.project` was absent; no authorized Supabase test identity was available. No mock/local test is represented as production evidence. A live unauthenticated production `POST /api/agent` probe in this execution returned HTTP 401. This verifies only the unauthenticated boundary; no authenticated production request, Notion API read, or deployment was performed.

## Configuration evidence

- Initial condition / source change: source already included the read-only Notion adapter and auth/page allowlists; this audit added a regression guard so all-empty successes cannot hide another page failure. No production config or secret was modified.
- Repository Worker name: `gudangai-rudy-pwa-69` in `wrangler.jsonc` — **VERIFIED locally**.
- Cloudflare production version, traffic allocation, routes, bindings, variables, secret names, and production-vs-preview parity: **BLOCKED** in this execution; the Cloudflare API token was not available and no Cloudflare-specific MCP/tool could inspect the Worker.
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

- `npm run test:notion`: **VERIFIED**, 10 passed / 0 failed. `npm run test:agent`: **VERIFIED**, 135 passed / 0 failed. The adapter and Rubee suites include safe fixtures for 401, 403/404, 429, provider 5xx, timeout, malformed JSON, authorized/unauthorized users, denied pages, partial/all-page failure (including empty-readable plus failed-page), empty content, and non-Notion zero-fetch behavior.
- `npm run test:notion`: **VERIFIED**, exit 0 (10 passed); `npm run test:agent`: **VERIFIED**, 135 passed / 0 failed; `npm test`: **VERIFIED**, exit 0 (40 Vitest files / 205 tests, plus 26 Node tests and 6 PWA assertions). `npm run lint`: **VERIFIED**, exit 0 (187 warnings, 0 errors). `npm run build`: **VERIFIED**, exit 0. `npm audit --omit=dev --no-package-lock --audit-level=moderate`: **VERIFIED**, exit 0, no production dependency findings. `npx wrangler deploy --dry-run`: **VERIFIED**, exit 0 for local config/bundle only; this did not read production config or deploy. `npm run test:e2e`: **BLOCKED**, exit 1 because Chromium could not start without system library `libnspr4.so`.
- Production unauthenticated `POST /api/agent`: **NOT TESTED** in this execution; a prior checked-in report records HTTP 401, which would evidence only the fail-closed auth boundary, not authenticated access or Notion.
- `npm run test:e2e`: **BLOCKED**, exit 1. The initial attempt lacked Chromium; `npx playwright install chromium` completed, but retry could not launch the browser because system library `libnspr4.so` is missing. The E2E spec did not execute. Responsive contract tests passed within `npm test`; no authenticated Notion flow was tested in a browser.

## Residual risk and rollback

Production version/config parity, real Notion token validity, allowlisted page read, unshared page behavior, authenticated authorized/unauthorized identities, and a trace lookup remain **BLOCKED**. No production deploy, secret rotation, allowlist migration, or Notion API call was made. After an approved review, rollback by reverting this PR; no schema/data migration or production state change requires reversal.

## Execution update — 2026-12-15

### Source-level checks
- **VERIFIED:** Supabase identity resolution precedes Notion retrieval in `handleAgent`.
- **VERIFIED:** `NOTION_ALLOWED_USER_IDS` denial occurs before any Notion request.
- **VERIFIED:** page IDs are normalized and checked against `NOTION_ALLOWED_PAGE_IDS` before each page/block read.
- **VERIFIED:** only read operations are exposed; token use is server-side.
- **VERIFIED:** provider failures use sanitized stable codes; HTTP 401 maps to invalid token, HTTP 403 maps to `NOTION_CAPABILITY_MISSING` (missing read-content capability), and HTTP 404 maps to `NOTION_PAGE_NOT_ACCESSIBLE` (missing/unshared page); empty readable content is distinct from provider failure; partial results retain explicit failure metadata.
- **VERSION DECISION:** the adapter remains pinned to raw HTTP API version `2022-06-28`. Notion's current versioning guidance says older API versions remain supported; `2026-12-01` introduces breaking changes, so this branch does not perform an unrelated API-version migration.
- **VERIFIED:** structured Worker log source includes a correlation identifier and bounded operational metadata only.
- **VERIFIED ON BRANCH / CI PENDING:** Notion success, failure, empty-content, and AI-provider-failure responses now return the same request correlation ID; the `dataSources` entry also includes it, along with partial-result and failure-count metadata.

### Live acceptance status
- **BLOCKED:** Worker-side `NOTION_API_KEY` validity cannot be proven from `notionConfigured: true`; health reports only non-empty configuration.
- **BLOCKED:** exact production `NOTION_ALLOWED_PAGE_IDS` and `NOTION_ALLOWED_USER_IDS` values cannot be read back safely from this execution context.
- **BLOCKED:** no authorized Supabase session was available to run approved-user success and unauthorized-user denial through the production app.
- **BLOCKED:** no production Notion page read or real Cloudflare trace receipt was captured.
- ChatGPT's connected Notion workspace access is separate from the Notion token used by the Cloudflare Worker and is not evidence of Worker authorization.

### Operator acceptance required
1. Confirm the Worker integration is connected to the intended non-sensitive project page in Notion.
2. Confirm the approved Supabase user UUID and exact page UUIDs in the Cloudflare Worker configuration without sharing secret values in chat.
3. Use the authenticated production app to request a Notion document through Rubee.
4. Confirm the response contains the expected page identity, source, and retrieval timestamp; then test a non-allowlisted user and page and verify denial before provider fetch.
5. Record request correlation ID and inspect redacted Cloudflare logs/traces. Do not enable high-volume tracing solely to force a test.
