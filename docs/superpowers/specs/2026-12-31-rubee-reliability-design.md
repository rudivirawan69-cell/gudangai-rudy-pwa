# Rubee Reliability Design — 2026-12-31

## Intent
Improve Agent Rubee request reliability and diagnosability without weakening live-data provenance, warehouse permissions, or transaction safety.

## Goals
- Return bounded, structured provider failures instead of leaving the PWA in an indefinite pending state.
- Preserve fallback behavior for provider failures that actually reject; do not race an un-cancellable Workers AI inference against a second billable provider.
- Persist provider failure exchanges through the existing history path where the existing schema and ownership contract permit it.
- Give each live-read/skill attempt a stable request correlation ID and structured, privacy-safe telemetry.
- Make the PWA release its loading state after a bounded request window and clearly distinguish timeout from a retry-safe failure.
- Add regression coverage for AI provider failure, live-read failure, history persistence, and UI timeout behavior.

## Non-goals / Anti-goals
- No direct spreadsheet writes, transaction execution, Apps Script changes, or changes to HOLD/MUTASI rules.
- No D1 production migration, production D1 writes, secret changes, Cloudflare configuration changes, or canonical deployment in this task.
- No automatic retry after an ambiguous timeout; that could duplicate inference or other side effects.
- No claim that a successful HTTP response proves D1 persistence; persistence outcomes remain separately observable.

## Approaches
1. Promise.race timeout + immediate provider fallback. Faster apparent recovery, but Workers AI binding documents no AbortSignal option; the original inference may continue while the fallback starts, creating overlapping compute and duplicate cost. Rejected.
2. Bounded client wait + explicit provider failure handling and structured server telemetry. The UI stops waiting and reports a timeout; backend fallback remains for actual provider rejection. This avoids intentionally launching a second provider while the first is still pending. Selected.
3. Replace Workers AI with another model/provider. Changes cost, availability, credentials, and output behavior without evidence that the model itself is the root cause. Rejected.

## Design
- Keep Workers AI primary and existing Anthropic fallback configuration unchanged.
- Map primary and fallback failures to stable safe codes and return a short operator-facing message; do not expose secrets or upstream response bodies.
- Include the same correlation ID in the response, provider failure log, live-read logs, and history metadata where supported.
- Route provider failure replies through the existing history helper so the attempt can be persisted; never silently mark persistence successful.
- Checked-in migration 0001 defines a legacy `agent_messages` shape, while `agentHistory.js` expects `agent_conversations` plus role-based `agent_messages`. Treat live history persistence as unverified until the actual target D1 schema is read back; this PR does not alter or migrate that schema.
- Add an opt-in skill-run persistence adapter using the existing agent_skill_runs column contract. It remains disabled unless AGENT_SKILL_RUNS_TELEMETRY_ENABLED=true. It stores only skill/action, warehouse ID, safe result code, latency, correlation ID, and trusted verified state; never raw prompts or provider output. Migration 0003 is ALTER-only and assumes a pre-existing table; do not apply it or enable the flag until the target D1 schema and migration state are verified.
- PWA request timeout is a user-interface deadline, not proof that remote inference was canceled. Show this distinction and avoid automatic retry.
- Preserve current live-read allowlists, payload validation, sourceReadAt requirements, read-only policy, and warehouse isolation.

## Constraints / Builder calls
- Existing stack: Cloudflare Worker JavaScript, React PWA, Node/Vitest tests, GitHub Actions.
- Work only on an isolated feature branch and open a draft PR.
- Require CI and review before merge; canonical production deploy remains a separate explicit operation.