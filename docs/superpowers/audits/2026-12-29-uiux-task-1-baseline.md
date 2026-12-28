# Task 1 — Baseline Inventory and Design-System Evidence

**Branch:** `uiux/pro-max-full-pwa-refresh`  
**Baseline:** `81e450d98b808e79721f465bc74e901c3753b92b`  
**Audit date:** 2026-12-29

## 1. Repository and UI stack

- React + Vite, React 19; Vitest/Testing Library; Playwright; Oxlint.
- Relevant scripts from `package.json`: `lint`, `test`, `test:agent`, `test:e2e`, `build`.
- UI-UX Pro Max is installed in-repository at `.agents/skills/ui-ux-pro-max/SKILL.md`.
- `AGENTS.md` requires use of the local skill, preservation of warehouse isolation, feature-branch work, and no merge/deploy without explicit authorization.
- UI stylesheet import order in `src/css-theme-imports.css` retains a large legacy compatibility stack, then shared 2026 foundation/page styles, existing interaction styles, and finally semantic theme authority plus professional page composition. Treat this order as an active cascade contract until proven otherwise.

## 2. Mandatory UI-UX Pro Max rules applied

Priority checks include:
- Accessibility: 4.5:1 normal text contrast, keyboard navigation, visible focus, labeled icon controls, meaningful alt text, reduced-motion support, and focus not obscured.
- Touch: 44px-class touch targets, adequate spacing, visible loading/error feedback, no hover-only actions.
- Responsive: mobile-first layout, no horizontal overflow, 16px mobile body text where practical, stable breakpoints and safe-area clearance.
- Visual consistency: semantic tokens, consistent elevation and icon language, one primary action per screen, no nested card patterns.
- Performance: reserve media/layout dimensions, avoid layout shift, lazy-load noncritical content.
- Forms and states: visible labels, local error feedback, distinct empty/loading/offline/sync states.

No new theme palette or style identity is introduced. Preserve the approved Soft Light, Deep Ocean, and Graphite Titanium identities.

## 3. HOLD / Mutasi UI status — explicit exclusion

**Decision:** the PWA must expose no HOLD or Mutasi UI/UX. This includes navigation/menu entries, routes, pages, panels, cards, action buttons, badges, explanatory copy, and themed visual treatments.

Baseline evidence:
- `src/App.jsx` page switch contains normal app pages (dashboard, stock, input, PO, Agent, history, settings, notifications, sync) and no dedicated HOLD or Mutasi page route.
- `e2e/mutation-history.spec.js` already asserts the retired Mutasi/HOLD menu buttons, page roots, and Mutasi history heading are absent, and that visiting the standard shell does not trigger mutation-history requests or stock writes.
- `src/pages/SyncQueuePage.jsx` defines `HOLD_MUTATION_UI_ENABLED = false`; queue flattening and item rendering exclude HOLD/HOLD_STAGING and paired-mutation items from the ordinary queue surface.
- `src/pages/InputPage.jsx` also defines `HOLD_MUTATION_UI_ENABLED = false`.
- Legacy HOLD/Mutasi code, data adapters, and historical components still exist in the repository. Their existence is not authorization to expose or style them. Do not delete or refactor operational mechanisms under this presentation-only scope.
- Future tests must assert absence of these UI surfaces; they must not add HOLD/Mutasi visual states as a supported user-facing feature.

## 4. Baseline deployment known issue (non-UI)

GitHub Actions run **#3605**, run ID `52373368936`, for baseline commit `81e450d`:
- Job **Verify source and production build**: passed. Lint, production build, Agent mobile smoke, and all-page responsive smoke steps passed.
- Job **Deploy canonical Cloudflare Worker**: failed at **Preflight current canonical runtime before D1 migration**.
- Additive Agent history migration, Worker deploy, post-deploy endpoint smoke, health/CORS verification, and production-target confirmation were skipped.
- This is a pre-existing production/runtime preflight blocker, not a UI defect or regression. Do not alter deployment workflow, D1, Worker, secrets, bindings, or production to resolve it in this UI project.
- Treat later build/deploy outcomes separately; do not infer production deployment success from the source/build job.

Run link: https://github.com/rudivirawan69-cell/gudangai-rudy-pwa/actions/runs/52373368936

## 5. Preview constraint

Vercel preview rate-limit failures reported around PR #437 are not a reliable UI quality signal. Primary evidence gates are repository lint, unit/contract tests, Agent tests, Playwright E2E, production build, and Playwright screenshots. Record preview availability separately; do not fail the UI work solely because preview hosting is rate-limited.

## 6. Warehouse isolation and transaction boundaries

- Preserve independent Front/Back warehouse routing, session keys, themes, data sources, and transaction contexts.
- Do not change authentication, transaction behavior, API contracts, Worker, D1/Supabase, Apps Script/Code.gs, spreadsheet IDs, queue writer, or deployment workflows.
- UI changes must not generate real production requests or writes during tests; use fixtures/mocks.
- The seven viewport targets remain 360, 375, 390, 430, 768, 1024, and 1440 CSS px.

## 7. Related open UI pull requests

- PR #408 (`uiux/system-wide-visual-refresh-2026-12-21`) remains open and non-mergeable. Its diff overlaps the shared theme cascade, navigation, dashboard, input, stock, history, Agent, and smoke-test files; it also modifies `MutasiHoldRiwayatPanel.jsx` and `MutationHistoryDashboard.jsx`. Do not merge/cherry-pick it wholesale.
- PR #433 (`fix/ci-smoke-sync-uiux-regressions-20261225`) remains open and non-mergeable. Its diff overlaps Playwright smoke, Agent mobile layout, menu CSS, and professional page CSS. Reuse only individually verified fixes after diff-level review; do not merge/cherry-pick wholesale.
- Neither PR is a clean dependency for this isolated refresh branch.

## 8. Baseline verification evidence

From run #3605 (`52373368936`) for `81e450d`:
- `npm run test:agent`: passed.
- `npm test`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run test:e2e`: 2 passed, including the retired HOLD/Mutasi route-absence/no-write test.
- `node scripts/smoke-pwa-pages.mjs`: passed; all three themes passed on the 390px page matrix, and PO theme/contrast checks passed at 360/390/430px.
- The smoke matrix in that run is not evidence for every requested width/theme combination; the new work must still cover all seven viewport widths.
- Deployment job failed separately at canonical runtime health preflight as recorded above.

## 9. Task 1 outcome

Baseline and design-system inventory are documented. The HOLD/Mutasi exclusion is now an explicit global constraint and Task 6 acceptance condition. Task 2 may begin only after this baseline note is committed; no application source code has been modified in Task 1.
