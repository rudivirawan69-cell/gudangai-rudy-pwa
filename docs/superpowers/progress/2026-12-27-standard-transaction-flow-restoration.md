# SDD ledger — plan: docs/superpowers/plans/2026-12-27-standard-transaction-flow-restoration.md

- Branch: restore/standard-transactions-no-hold-mutasi-ui-20261227
- PR: #436 (draft, unmerged)
- Base: 7972559f750cd949d6fc47b75e8156b1d15072a8
- Current head: 28b8a622ddfcb71402105543bfc43177df76b6d1
- Scope: restore standard per-item transaction flow; retire operator-facing HOLD/Mutasi UI; preserve merged three-theme system.
- UI/UX Pro Max: repository skill at .agents/skills/ui-ux-pro-max/SKILL.md retained and used as design authority; existing three theme tokens/material recipes unchanged.
- Transaction engine: normal sync has no automatic HOLD preflight; paired ledger path remains explicitly opt-in and is not reachable from operator navigation.
- Historical data: local/server HOLD and Mutasi records were not deleted.
- Production: no production writes, merge, or deployment.
- Task 1: contract tests added; initial CI exposed expected old contracts and tests were updated.
- Task 2: normal sync preflight removed; stable identity/read-back/partial-result logic preserved.
- Task 3: route/menu/input/sync/back-warehouse/AI shortcut UI retired.
- Task 4: CI rerun in progress; browser smoke/build/lint must all pass before PR can be marked ready.
