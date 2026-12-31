# Rubee Reliability Implementation Plan — 2026-12-31

Branch: `fix/rubee-reliability-20261231`
Base: `main` at `c9b45c071586388741b75abf7137240d1c274460`

## Work items
1. **Baseline and compatibility**
   - Confirm the current Worker provider flow, frontend send lifecycle, history schema, and telemetry migration assumptions.
   - Record the known schema mismatch/unknowns; do not assume migration 0003 is safe to apply remotely.
   - Confirm the target D1 history schema: checked-in migration 0001 is legacy-shaped, but the current helper expects `agent_conversations` and role-based `agent_messages`.
2. **Regression tests first**
   - Add route-level tests proving provider failures return stable codes and use the history persistence path.
   - Add tests proving live-read failures remain fail-closed and include correlation IDs.
   - Add frontend tests for bounded waiting, timeout messaging, and no automatic resubmission.
3. **Minimal Worker changes**
   - Add/propagate a request correlation ID to all /api/agent paths.
   - Route terminal provider failure responses through the history helper with a safe assistant failure message.
   - Add privacy-safe provider outcome logs with provider, stage, code, elapsed time, and correlation ID; never log prompt, completion, secrets, or raw provider bodies.
   - Keep fallback only for actual primary provider rejection. Do not create an un-cancellable timeout race.
   - Connect opt-in `agent_skill_runs` persistence behind `AGENT_SKILL_RUNS_TELEMETRY_ENABLED`; keep it disabled until the target D1 table and migration 0003 are verified.
4. **Frontend resilience**
   - Bound the PWA wait with an AbortController deadline.
   - On timeout, remove the pending placeholder, clear loading/voice state, show a specific message, and do not auto-retry.
   - Keep manual retry user-initiated and preserve existing request de-duplication guard.
5. **Verification**
   - Run targeted Agent Worker tests, history tests, UI tests, full test suite, lint, and build through CI.
   - Check changed files/diff for transaction-path, Apps Script, migration, secret, and production-target drift.
   - Review the draft PR and resolve critical/high findings before requesting merge.
6. **Promotion**
   - No merge, production D1 migration, secret edit, or canonical deployment in this implementation. Those require separate gates and explicit approval.

## Acceptance criteria
- Primary provider success unchanged.
- Primary provider rejection still invokes configured fallback once.
- Primary + fallback failure returns a safe structured error with correlation ID and persists the failure exchange where the existing D1 contract is present.
- Live-read failure remains read-only and cannot be mistaken for verified stock.
- Frontend timeout exits pending state and never automatically resends.
- Skill-run persistence remains disabled by default until D1 schema/migration verification and explicit feature-flag activation.
- No transaction, Apps Script, HOLD/MUTASI, or canonical deployment changes.
- CI tests, lint, and build pass; PR diff review has no unresolved critical/high findings.