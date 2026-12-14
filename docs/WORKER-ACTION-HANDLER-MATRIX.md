# Worker Action / Handler Matrix

## Status

Source-level routing and Notion controls: **VERIFIED**. Production routing parity: **BLOCKED** pending authenticated Cloudflare inspection. Matrix is derived from checked-in source, not an assertion about a live deployment.

| Entry point / stage | Handler | Authorization / guard | Upstream effect | Failure behavior |
|---|---|---|---|---|
| `/api/agent` | `handleAgent` | Request validation, then Supabase session authentication | Agent runtime; Notion only when message matches Notion intent | Existing request/auth errors remain separate from Notion failures |
| `/api/claude` | `handleAgent` | Same session and request validation | Same agent pipeline | Same behavior as `/api/agent` |
| Notion intent gate | `isNotionDocumentationIntent` | Message must match configured documentation intent | None when false | Returns `null`; no Notion fetch |
| User allowlist | `gatherNotionDocumentation` | Authenticated user ID must match `NOTION_ALLOWED_USER_IDS` | None on deny | `NOTION_USER_FORBIDDEN` / HTTP 403 before network |
| Configuration check | `gatherNotionDocumentation` | `NOTION_API_KEY` and non-empty page allowlist required | None when absent | `NOTION_NOT_CONFIGURED` / HTTP 503 |
| Page allowlist | adapter `requireAllowedPage` | Canonical page ID must match explicit allowlist | None on deny | `NOTION_PAGE_NOT_ALLOWLISTED` / HTTP 403 |
| Page metadata + block read | adapter `getPage` | Allowlist rechecked; GET only | Notion `/pages/{id}` and `/blocks/{id}/children` | Stable auth/access/rate-limit/timeout/provider error codes; bounded block and text counts |
| Rubee context | Worker context formatter | Notion payload treated as untrusted text | No additional upstream calls | Partial-read warning is included; empty content is explicit |

## Notion error mapping

| Upstream / local condition | Code | Client status |
|---|---|---:|
| HTTP 401 | `NOTION_AUTH_INVALID` | 502 |
| HTTP 403 or 404 resource access/ID state | `NOTION_PAGE_NOT_ACCESSIBLE` | 502 / 404 |
| Page ID rejected locally | `NOTION_PAGE_NOT_ALLOWLISTED` | 403 |
| Authenticated user rejected locally | `NOTION_USER_FORBIDDEN` | 403 |
| HTTP 429 | `NOTION_RATE_LIMITED` | 503 |
| Abort timeout | `NOTION_TIMEOUT` | 504 |
| Other upstream/network/invalid response | `NOTION_PROVIDER_ERROR` | 502 |
| All readable pages have no text | `NOTION_EMPTY_CONTENT` | successful read, explicit code |

Notion's HTTP 404 does not identify whether an ID is invalid, deleted, or not shared with the integration. The response deliberately groups these as inaccessible rather than claiming to distinguish them.

## Side-effect boundary

Notion operations are read-only. This change does not touch Supabase schema/auth, warehouse actions, Apps Script, spreadsheet formulas, PO, SyncQueue, stock transactions, or write permissions.

## Validation, residual risk, and rollback

- `npm run test:agent`: **VERIFIED**, 134 passed / 0 failed. Includes user-deny-before-fetch, page-deny-before-fetch, invalid token, ambiguous 404, partial/all-page failure, non-Notion no-fetch, auth routing, and Anthropic fallback fixtures.
- `npm test`: **VERIFIED**, exit 0. `npm run lint`: **VERIFIED**, exit 0 (187 warnings, 0 errors). `npm run build`: **VERIFIED**, exit 0.
- `npm run test:e2e`: **BLOCKED**, Chromium headless executable absent. Manual sign-in-shell smoke is not a substitute for the assistant E2E test.
- Production endpoint unauthenticated `POST /api/agent`: **VERIFIED**, HTTP 401. Authenticated production behavior remains **NOT TESTED**.
- Residual risk: production routing/authorization parity and real Notion responses are unverified; 404 cannot distinguish invalid, deleted, or unshared page IDs.
- Rollback: revert only the associated Notion/telemetry source changes. No production deployment or schema/data change occurred.
