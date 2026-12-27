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
- Inspected PR #399 and #433 diffs and verified current main Code.gs + Worker source.
- PR #399's core knowledge modes and provenance validation are already implemented on main; its old worker patch is superseded by current `resolveAgentKnowledgeRequest`, so no duplicate Worker implementation is imported.
- PR #399 mutation-draft UI/data changes and mutation-specific component tests are explicitly excluded.
- PR #433's Agent heading scoping and most navigation smoke selectors are already present on main; its old E2E mutation-history change is excluded.
- Exact implementation allowlist: `tests/agent-mobile-contract.test.mjs`, `package.json`, `scripts/smoke-pwa-pages.mjs`, and `src/pages/AIAssistantPage.jsx`. UI theme CSS, Worker, Code.gs, and database files are not to be modified.
- Expected: only stale preflight smoke behavior and compact Agent spacing change; Rubee knowledge contract remains untouched and covered by existing tests.

## Task 2 — Rubee read-only knowledge
- No runtime knowledge code is needed: main already exposes context/page/search/registry/mutasi through `getAgentKnowledge`, validates canonical UTC `sourceReadAt`, and keeps direct draft actions in `BLOCKED_AGENT_ACTIONS`.
- Preserve this as a no-op extraction decision; retain existing `tests/agent-knowledge.test.mjs` and Agent Worker tests as the knowledge regression gate.
- Expected: no Worker/Code.gs changes and no new mutation action is exposed.

## Task 3 — Agent mobile UX and smoke tests
- Added a failing-first contract test for Agent compact spacing, standard queue smoke behavior, and retention of the three-theme/UI-UX Pro Max foundation.
- Verify RED on the current PR head before implementation.
- Apply only the compact spacing delta from PR #433 to `AIAssistantPage.jsx`.
- Remove the stale second-stage preflight click from `scripts/smoke-pwa-pages.mjs`; preserve the one-write assertion and empty-queue assertion.
- Expected: mobile layout uses compact spacing and smoke validates the PR #436 direct-dispatch flow without retired UI.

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
