# Plan: Rubee read-only and Agent mobile consolidation

Base: `6db7385ddb777e7df5b1b5f2b0a3134983bf45d4` (main after PR #436)
Branch: `integration/rubee-agent-mobile-clean-20261227`

## Goal
Extract only independently useful Rubee read-only knowledge/provenance improvements and Agent mobile layout/test fixes from PRs #399 and #433. Keep PR #436 transaction rules authoritative.

## Global constraints
- Never restore operator-facing HOLD/Mutasi pages, cards, navigation, draft creation, or mutation recommendation polling.
- Preserve legacy historical records and backend compatibility; do not delete data or schema.
- Do not change Apps Script, Google Sheets, Supabase, D1, authentication, service worker, Worker bindings, or deployment configuration.
- Preserve the current three-theme design system from PR #427 and the installed `.agents/skills/ui-ux-pro-max/SKILL.md`.
- Do not merge or deploy. This branch must end as a reviewable PR with CI evidence.
- Do not weaken tests or selectors to hide regressions.

## Task 1 — Source audit and extraction map
- Inspect PR #399 and #433 diffs against the current main base.
- Identify exact Rubee knowledge/provenance hunks and Agent mobile spacing/test hunks.
- Reject all mutation draft/card/InputPage mutation UI and obsolete mutation-history E2E.
- Record the exact file allowlist and decisions in this plan before source edits.
- Expected: each proposed hunk maps to an allowed file and a test; no production transaction/backend mutation.

## Task 2 — Rubee read-only knowledge
- Add/adjust tests first for schema validation, provenance requirements, read-only knowledge mode, and rejection of mutation/draft actions.
- Verify RED before implementation.
- Port only safe Rubee knowledge/handler/documentation changes from PR #399.
- Preserve blocked action list and ensure no new write action is exposed.
- Expected: focused tests prove read-only behavior and fail if mutation action is reachable.

## Task 3 — Agent mobile UX and smoke tests
- Add/adjust tests first for mobile Agent spacing and heading scoping.
- Verify RED before implementation.
- Port only Agent mobile layout and valid page smoke improvements from PR #433.
- Remove stale expectations only where they assert retired HOLD/Mutasi UI; preserve transaction and accessibility assertions.
- Expected: mobile layout remains usable at 360–430px and no retired routes are referenced.

## Task 4 — Full verification and review
- Run full regression suite, lint, production build, Worker security tests, Agent tests, and browser/responsive smoke.
- Verify the three themes and UI-UX Pro Max skill remain present.
- Review full diff for accidental HOLD/Mutasi UI, writes, binding changes, and deployment changes.
- Expected: all required checks pass; otherwise document exact blocker and leave PR draft.

## Interfaces and preflight
- Task 2 consumes Worker routing/action guards and knowledge contract; Task 3 consumes App route/navigation and smoke selectors. They are separate surfaces.
- Shared boundary: both must preserve the retired HOLD/Mutasi UI contract established by PR #436.
- Ruling: split the work into one branch/PR with isolated commits, but keep Rubee and Agent changes in separate commits — their files and failure modes differ, while a single review surface reduces duplicated CI and integration churn. Cost if wrong: a regression could couple the two areas; separate commits and tests make it bisectable.

## Review focus
- Knowledge endpoints must not bypass `BLOCKED_AGENT_ACTIONS`.
- `codegs` and read-only knowledge modes must retain provenance validation.
- No mutation draft UI, card, route, poll, or action is reintroduced.
- Mobile changes must not alter Agent conversation behavior or navigation semantics.
- All three approved themes and responsive widths remain intact.
