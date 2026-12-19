# GudangAI Dual-Warehouse Synchronization — Technical Design

**Date:** 2026-12-19  
**Status:** Approved direction; implementation remains gated  
**Repository:** `rudivirawan69-cell/gudangai-rudy-pwa`

## Intent

Provide one trustworthy operational view of synchronization across Gudang Depan and Gudang Belakang. Operators must be able to distinguish connectivity, queued work, processing, confirmed writes, ambiguous outcomes, and rejected transactions without guessing or accidentally duplicating stock movements.

## Goals

- Show independent health and freshness for FRONT and BACK.
- Preserve strict warehouse routing and data isolation.
- Make transaction state and evidence visible to operators.
- Prevent duplicate writes when requests time out or are retried.
- Confirm success from source-side read-back, not merely HTTP success.
- Preserve the existing PWA, authentication, Worker, Apps Script, Supabase, D1, and spreadsheet architecture.
- Provide accessible responsive UI for 360–430 px mobile widths and desktop layouts.

## Non-goals

- Replace Google Sheets as the stock source of truth.
- Rebuild the Worker or Apps Script backend wholesale.
- Change purchase-order, stock-formula, or stock-reconciliation rules.
- Enable automatic CV/PT mutations or automatic approval of drafts.
- Use production spreadsheet data as a preview/test fixture.
- Change canonical Worker bindings, secrets, or production variables as part of feature development.

## Anti-goals

- Never report a transaction as successful based only on a 2xx response.
- Never retry an ambiguous write until the source has been checked using the same transaction identity.
- Never route FRONT requests to BACK or vice versa.
- Never write dashboard totals, Stock CV/PT, Purchase Order, or formula columns.
- Never expose credentials, raw sensitive payloads, or another user's records in the UI/logs.
- Never deploy to the canonical production Worker as part of implementation or PR validation.

## Approaches considered

1. **UI-only status aggregation.** Fastest, but it can make stale or assumed connectivity look healthy and does not prevent duplicate writes. Rejected as insufficient for stock integrity.
2. **Backend-first transaction engine replacement.** Strong control but too invasive; it risks changing the established Apps Script and spreadsheet transaction paths. Rejected.
3. **Incremental operational control layer (selected).** Reuse current read/write contracts, add independent read-only health/freshness probes, explicit queue states, transaction identity/idempotency checks, source read-back evidence, and an operator-focused UI. This is the approved Approach B because it improves observability and safety without replacing the stock system.

## Architecture

- **PWA:** renders per-warehouse connection state, queue state, transaction detail, and operator-safe actions.
- **Cloudflare Worker:** remains the authenticated API boundary and enforces routing, permissions, and safe response contracts.
- **Apps Script FRONT/BACK:** remain separate gateways and continue owning their respective spreadsheet operations.
- **Google Sheets:** remain authoritative for stock and transaction records.
- **Supabase:** remains responsible for authentication/RLS and staged mutation drafts.
- **Cloudflare D1:** remains responsible for Agent conversation/history/audit records; it is not a stock ledger.

## Existing repository baseline

The repository already has an authenticated read-only diagnostic route: `GET /api/agent/diagnostics` in `worker.js`. It verifies the Supabase access token, probes FRONT through the Sheets `ping` action and BACK through the BACK `health` action independently, and returns per-warehouse `configured`, `reachable`, and safe `code` fields. The existing Worker test `scripts/test-agent-worker.mjs` verifies independent probes and that FRONT/BACK credentials are not returned.

The current limitation is that the route reports only a point-in-time boolean reachability result: it does not expose source-read freshness or independently validated warehouse identity. The current Settings connection test uses `healthCheck()` for the FRONT path and does not present the two-warehouse diagnostic result as a unified operational view.

Therefore B1 must extend and test this existing diagnostic contract and connect it to the UI; it must not create a duplicate diagnostics endpoint or infer source freshness from `checkedAt`. A probe is healthy only when the correct warehouse responds with a valid, attributable source result.

## Transaction state contract

Use explicit states, mapped to existing persisted values where compatibility requires it:

- `DRAFT`: local draft not submitted.
- `QUEUED`: accepted into the local/approved queue but not sent.
- `PROCESSING`: request is in flight.
- `CONFIRMED`: source-side read-back proves the transaction was recorded.
- `HOLD`: intentionally held or moved to a separately reviewed mutation path; not an ordinary completed stock write.
- `NEEDS_VERIFICATION`: outcome is ambiguous; do not auto-resend.
- `REJECTED`: deterministic validation or authorization rejection.
- `FAILED`: a definitive transport/backend failure where no write was applied can be established.
- `DUPLICATE`: the same transaction identity was already applied; do not write again.

Each transaction should carry a stable `clientItemId` / transaction identity, warehouse, action/type, item code, quantity, actor, creation time, attempt metadata, and source read-back evidence. Reuse the existing stable identity when retrying. Do not invent a second ID for a retry.

## Health and freshness contract

FRONT and BACK health are independent. A successful configuration check is not proof of live reachability. UI status must distinguish:

- `CONFIGURED`: required endpoint/binding is present.
- `REACHABLE`: a safe read-only probe completed successfully.
- `STALE`: last successful probe exceeds the agreed freshness window.
- `DEGRADED`: partial capability or validation problem.
- `UNAVAILABLE`: read-only probe failed.
- `UNKNOWN`: no probe evidence is available.

Every health result includes warehouse identity, checked-at time, source-read time where available, and a safe reason code. Never show a green status from configuration presence alone.

## Safety and data invariants

- Spreadsheet stock remains the source of truth; `Stock Akhir` remains the current stock balance.
- Keep FRONT and BACK endpoint/spreadsheet identity separate.
- Preserve existing authenticated user identity from the verified session; never trust a caller-supplied `user_id` for authorization.
- Preserve FRONT allowlist and BACK write enablement checks, with per-warehouse enforcement.
- Keep Rubee operational data access read-only.
- CV/PT mutation remains a staged, reviewed workflow; no automatic execution.
- Writes remain restricted to explicitly permitted transaction actions. Formula columns, Stock CV/PT, Dashboard, and PO data are not writable by this feature.
- Preview uses isolated placeholder endpoints/IDs or deterministic fixtures; no production spreadsheet credentials or endpoints.

## UI/UX requirements

- A dedicated Synchronization Center with independent FRONT/BACK health cards.
- Summary counts for queued, processing, confirmed, hold, needs-verification, rejected/failed.
- Filters by warehouse, status, date, and transaction type.
- Detail view with stable transaction ID, actor, timestamps, last safe error, and read-back evidence.
- Retry action only for definitive safe cases; ambiguous cases show Verify first.
- Status always uses text and icon as well as color.
- Accessible focus, readable contrast, empty/loading/offline/error states.
- Mobile-first layout at 360–430 px; desktop adapts without nesting independent cards.
- Preserve existing route/navigation and visual themes.

## Observability and privacy

- Log correlation ID, transaction ID, warehouse, action, state transition, elapsed time, and safe reason code.
- Do not log tokens, API keys, full authorization headers, or raw spreadsheet payloads.
- Keep production tracing disabled unless separately approved. Any proposed change to observability must be reviewed as a separate configuration decision.

## Delivery and deployment policy

Implementation occurs on isolated feature branches and separate PRs. Each PR must have focused tests, review, and evidence. No merge is implied by passing tests. No production deployment, remote D1 migration, Worker variable/secret mutation, or canonical-domain change is allowed until every production gate passes and the operator explicitly approves deployment.

## Production gates

1. Baseline source syntax and CI pass on the exact candidate commit.
2. FRONT read-only health and source freshness verified independently.
3. BACK read-only health and source freshness verified independently.
4. Routing isolation and authorization tests pass.
5. Queue state transitions and idempotency tests pass, including timeout/ambiguous response.
6. Source read-back tests prove confirmed vs unconfirmed outcomes.
7. Formula/PO/Stock CV/PT write-protection tests pass.
8. Supabase ownership/RLS tests pass for staged drafts and history.
9. Full unit, integration, lint, build, E2E, and responsive smoke tests pass.
10. Preview validation uses isolated fixtures and does not contact production data sources.
11. D1 migration reviewed for additive/backward-compatible behavior and recovery plan.
12. Production observability configuration reviewed; tracing remains off unless separately approved.
13. Final PR review complete; candidate main SHA and release notes recorded.
14. Explicit operator approval for production deployment is obtained separately.

## Rollback and recovery

- Prefer additive schema changes only.
- Keep old API response fields compatible while adding explicit status/evidence fields.
- If an ambiguous write occurs, stop retrying and reconcile by stable transaction identity against the source.
- If a preview fails, discard the preview branch; do not attempt production rollback because production was not changed.
- For an approved future deployment, document the previous Worker version, migration state, and exact recovery sequence before starting.
