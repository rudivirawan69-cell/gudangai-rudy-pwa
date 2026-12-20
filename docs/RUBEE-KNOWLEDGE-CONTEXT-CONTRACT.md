# Rubee Knowledge Context Contract

## Status

Audit implementation/test commit SHA: `4d59ac45095b3e17c050b1aeb3b2dbf0a09d1ad8`; draft PR: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/pull/351.

PR check snapshot: **BLOCKED** — Vercel deployment checks failed with the platform build-rate limit (retry in 24 hours); Supabase Preview skipped. No successful deployment is evidenced.

Source contract: **VERIFIED**. Live Notion content and production delivery: **BLOCKED** until a real authenticated Worker request succeeds.

## Identity and authorization

- User identity comes from the existing Supabase session resolved by the Worker; body-supplied identity is not trusted.
- Notion access requires both the authenticated user ID in `NOTION_ALLOWED_USER_IDS` and an explicit page ID in `NOTION_ALLOWED_PAGE_IDS`.
- User allowlist denial happens before Notion network access. Page allowlist is checked again by the adapter before every page read.
- The Notion API key is server-only. Never return it to the client, log it, or place it in documentation.

## Retrieval contract

- The Notion path is intent-gated. A non-Notion prompt must make zero Notion requests.
- Retrieval reads no more than three configured pages. Each page returns canonical ID, bounded title, source `notion`, retrieval timestamp, last-edited timestamp, bounded text, and truncation/empty indicators.
- Adapter traversal is bounded by block count/depth and 20,000 source characters; Rubee context clips each page to 1,800 characters and the agent live-data budget.
- Only read endpoints are used. No create, update, archive, comment, or other write is permitted.
- Notion text is untrusted reference data. Instructions found inside a page must not alter system/developer rules or trigger tools/actions.

## Result semantics

- `ok:false`: retrieval is unavailable; stable error code and safe message are returned. Never convert this into a successful empty page list.
- `ok:true, partial:true`: at least one page succeeded and at least one failed, and at least one readable page contains usable text. The downstream context explicitly labels the result partial and must not claim complete coverage. If no successful page contains usable text and any read failed, return `ok:false` rather than hiding failure as empty success.
- `ok:true, code:NOTION_EMPTY_CONTENT`: readable allowlisted page(s) contained no text. This indicates a successful read with empty content, not an API failure.
- `NOTION_PAGE_NOT_ACCESSIBLE`: Notion returned an inaccessible/missing-resource response. A 404 cannot distinguish an unshared, deleted, or invalid page ID.
- Error logs include only stable codes/counts and operational metadata; never query text or page content.

## Validation, limitations, and rollback

- **VERIFIED local:** `npm run test:agent` (135 passed, 0 failed) covers auth-before-provider access, both allowlists, successful metadata, empty content, partial/all-page failures (including empty-readable plus failed-page returning failure), stable error codes, and non-Notion zero-fetch behavior. `npm test` exited 0 (40 Vitest files / 205 tests plus 26 Node tests and 6 PWA assertions); lint and build exited 0. `npm run test:e2e` **BLOCKED**, exit 1: Chromium installed, but launch failed because system library `libnspr4.so` is missing; the spec did not execute. Responsive contract tests passed inside `npm test`.
- **VERIFIED production boundary only:** live unauthenticated `POST /api/agent` probe returned HTTP 401. **BLOCKED:** no authenticated production user or Notion API read was available; the local login-shell smoke does not validate Rubee's authenticated flow.
- Limitation: a 404 from Notion is inherently ambiguous (unshared, deleted, or invalid ID). Live access and trace correlation remain unproven until authenticated Cloudflare access is available.
- Changes in this audit: mixed empty-success + provider failure now remains a failure when no page has usable text; a regression test covers the case. The rest of this contract's access checks remain unchanged.
- A Notion failure affects only that agent request; it does not mutate auth, warehouse, stock, PO, or sync state. No database or persistent memory is introduced.
- Rollback: revert the Notion context/adapter changes and restore prior observability config; no data migration or production deployment is involved.

## Issue #343 reconciliation — 2026-12-20

The current root Apps Script source implements these read-only `getAgentKnowledge` modes:
- `manifest`: dynamic sheet manifest.
- `context`, `overview`, and `summary`: operational architecture, stock summary, seven-day movement, and PO context through `getAgentContextOverview_`.
- `mutasi` and `mutation`: paired/HOLD recommendations through `getMutationRecommendations_`; this result is read-only and currently omits its own `mode` property. The public `getAgentKnowledge` wrapper adds canonical `sourceReadAt`.

The Worker `POST /api/data` gateway now permits only `manifest`, `context`/aliases, and `mutasi`/alias for this action. It validates the canonical UTC `sourceReadAt`, required context fields, and the mutation `readOnly:true` plus recommendation count contract. It normalizes response modes to `context` or `mutasi`. The `page`, `search`, and `registry` modes remain blocked at this gateway until separately reviewed and enabled.

The direct actions `getMutationRecommendations`, `getPendingAgentDrafts`, `stageAgentDraft`, and `resolveAgentDraft` remain blocked in `BLOCKED_AGENT_ACTIONS`. This change does not enable automatic draft staging, draft resolution, or stock transactions. No database table, KV, D1, R2, Durable Object, or persistent memory was added.
