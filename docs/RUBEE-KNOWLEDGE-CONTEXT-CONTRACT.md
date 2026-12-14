# Rubee Knowledge Context Contract

## Status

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
- `ok:true, partial:true`: at least one page succeeded and at least one failed. The downstream context explicitly labels the result partial and must not claim complete coverage.
- `ok:true, code:NOTION_EMPTY_CONTENT`: readable allowlisted page(s) contained no text. This indicates a successful read with empty content, not an API failure.
- `NOTION_PAGE_NOT_ACCESSIBLE`: Notion returned an inaccessible/missing-resource response. A 404 cannot distinguish an unshared, deleted, or invalid page ID.
- Error logs include only stable codes/counts and operational metadata; never query text or page content.

## Validation, limitations, and rollback

- **VERIFIED local:** `npm run test:agent` (134 passed, 0 failed) covers auth-before-provider access, both allowlists, successful metadata, empty content, partial/all-page failures, stable error codes, and non-Notion zero-fetch behavior. `npm test`, lint, and build all exited 0; lint reported 187 warnings and 0 errors.
- **VERIFIED production boundary only:** unauthenticated `POST /api/agent` returned 401. **BLOCKED:** no authenticated production user or Notion API read was available; the local login-shell smoke does not validate Rubee's authenticated flow.
- Limitation: a 404 from Notion is inherently ambiguous (unshared, deleted, or invalid ID). Live access and trace correlation remain unproven until authenticated Cloudflare access is available.
- A Notion failure affects only that agent request; it does not mutate auth, warehouse, stock, PO, or sync state. No database or persistent memory is introduced.
- Rollback: revert the Notion context/adapter changes and restore prior observability config; no data migration or production deployment is involved.
