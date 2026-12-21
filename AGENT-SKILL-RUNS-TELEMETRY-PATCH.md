# Agent skill runs telemetry patch (prepare only)

## Scope

This patch adds two diagnostic fields to the existing SQLite/D1 `agent_skill_runs` table:

- `correlation_id TEXT`: associates a persisted skill run with the corresponding request/event correlation ID.
- `verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1))`: explicit fail-closed verification state.

It also adds `idx_agent_skill_runs_correlation` for correlation lookups.

This migration is deliberately separate from `0002_transaction_shadow_events.sql`. It does not create or modify the transaction shadow ledger.

## Existing schema assumption

The migration assumes `agent_skill_runs` already exists with the schema supplied for this patch. The local regression test creates that baseline schema before applying migration 0003.

## Migration behavior

SQLite `ALTER TABLE ADD COLUMN` is not idempotent. This migration must be applied exactly once through the D1 migration mechanism, which records applied migrations. Do not run the SQL manually twice. The index creation is independently idempotent.

The new `verified` field defaults to 0. A run must be explicitly marked verified by trusted validation logic; a successful action log alone must not set it to 1.

## Validation

Run:

```sh
python3 scripts/test-agent-skill-runs-telemetry.py
```

The test verifies column metadata, index existence, explicit correlation round-trip, default verified=0, and rejection of values outside 0/1.

## Important limitation

This patch changes the schema only. It does not yet connect `rubee.action` to D1 persistence. A separate Worker integration patch must:
1. use the same correlation ID as the request's `rubee.action` event;
2. persist one row per actual skill invocation;
3. map accepted/rejected status and duration without storing sensitive raw input;
4. set `verified=1` only after a successful trusted verification;
5. surface persistence failure distinctly and never report it as a successful persisted run.

## Promotion gate

- [ ] Review Worker skill invocation and D1 write path.
- [ ] Confirm this exact table exists in the target D1 database.
- [ ] Run CI and inspect its result.
- [ ] Apply only after explicit approval, using the correct D1 target.
- [ ] Verify schema and a controlled test record in an isolated test D1 first.

No remote D1 migration, production write, merge, deploy, or secret change is part of this patch.
