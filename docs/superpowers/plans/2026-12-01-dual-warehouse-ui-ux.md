# Dual Warehouse UI/UX Preparation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prepare and implement a shared UI design language for Gudang Depan and Gudang Belakang while preserving independent warehouse contexts.

**Architecture:** Reuse semantic visual tokens and reusable UI components, with separate route/data/storage/theme/transaction/sync contexts for each warehouse. Front remains behavior-compatible; Back screens render only from a verified Back adapter and otherwise show truthful unavailable/empty states.

**Tech Stack:** React, existing CSS/theme tokens, Vite, Vitest, oxlint, GitHub PR workflow, Canva design references, UI UX Pro Max, Superpowers.

**Spec:** `docs/ui-ux/GUDANG69-DUAL-WAREHOUSE-DESIGN-SPEC.md`

## Global Constraints

- Do not alter the Gudang Depan header.
- Preserve existing Front theme identifiers and behavior: `soft_light/light`, `deep_ocean/dark`, `graphite_titanium/warm_productive`.
- Keep Front and Back data, storage/cache namespaces, theme state, transaction context, and sync state isolated.
- Do not fabricate Back data, timestamps, API availability, or connection state.
- UI-only changes must not alter auth, API contracts, Worker, Code.gs, spreadsheet IDs, sync semantics, or deployment workflows.
- Validate 360px, 375px, 768px, and 1024px widths.
- Run lint, tests, and production build; report only checks actually run.
- Use feature branches and PRs; no merge/deploy without explicit approval.

## Review Focus

- Back adapter absent or unavailable: Back screens must not fall back to Front data.
- Missing timestamps: show unavailable rather than deriving or inventing one.
- Partial Back catalog: show source-backed counts and honest partial coverage, not a fabricated total.
- Slow/offline requests: preserve last confirmed state with a clear stale/offline indicator, according to existing data semantics.
- Theme switching: all shared components remain legible across all three Front themes without changing theme persistence.

---

### Task 1: Design-system inventory and token map

**Files:**
- Create/update only after review: `docs/ui-ux/GUDANG69-DUAL-WAREHOUSE-DESIGN-SPEC.md`
- Inspect: `src/theme-tokens.css`, `src/ui-three-page-themes.css`, `src/theme-enterprise-overrides.css`, `src/css-theme-imports.css`

**Interfaces:**
- Consumes: existing CSS custom properties and current theme identifiers.
- Produces: a token map for surfaces, text, borders, accent, semantic status, focus, and interaction states; no theme migration.

- [ ] Inventory existing tokens and overrides.
- [ ] Map every required component state to semantic tokens.
- [ ] Check contrast for all three Front themes.
- [ ] Record any token gaps without changing runtime behavior during this inventory.

### Task 2: Shared component patterns

**Files:**
- Inspect and selectively modify existing components in `src/components/` and stylesheets adjacent to each page.
- Add focused tests beside existing Vitest tests where practical.

**Interfaces:**
- Consumes: Task 1 semantic token map.
- Produces: reusable visual patterns for cards/surfaces, buttons, inputs, filters, status labels, empty/loading/error states, and responsive data rows.

- [ ] Write regression tests for selected states and accessible labels before implementation.
- [ ] Verify the tests fail for missing/incorrect state behavior.
- [ ] Implement the smallest component/style changes that pass.
- [ ] Verify no nested-card or decorative ghost-shadow regressions.

### Task 3: Gudang Depan screen refinement

**Files:**
- Inspect and selectively modify `src/pages/DashboardPage.jsx`, `InputPage.jsx`, `StokPage.jsx`, `RiwayatPage.jsx`, `SyncQueuePage.jsx`, and their page styles.
- Do not modify the header component or its styling.

**Interfaces:**
- Consumes: shared patterns from Task 2 and existing Front adapters.
- Produces: approved Front visual refinement with unchanged transaction and data semantics.

- [ ] Add tests for the Beranda hierarchy and collapsible system-status section.
- [ ] Add tests for transaction/method selected states and independent Riwayat filters.
- [ ] Implement UI refinements without changing API calls, transaction payloads, queue timing, or history merge semantics.
- [ ] Verify the header and all three Front themes are unchanged in behavior.

### Task 4: Gudang Belakang screen foundation

**Files:**
- Inspect Back integration on the actual implementation branch before selecting files.
- Candidate new files only after adapter verification: Back route/page components and Back-specific style/context modules.

**Interfaces:**
- Consumes: a verified Back adapter and shared visual patterns.
- Produces: Back-specific screen state that never reads Front data or storage keys.

- [ ] Confirm the Back API/client is present on the target branch and inspect its actual exports.
- [ ] Write tests proving Back screens never invoke Front adapters or reuse Front storage keys.
- [ ] Write tests for missing API, empty catalog, partial catalog, missing timestamp, loading, and failure.
- [ ] Implement Back UI only for capabilities supported by the verified adapter.
- [ ] If the adapter is absent, stop at a truthful unavailable-state design; do not simulate working functionality.

### Task 5: Responsive and accessibility verification

**Files:**
- Tests and styles touched by Tasks 2–4.

**Interfaces:**
- Consumes: completed Front and supported Back UI.
- Produces: responsive/accessibility evidence and regression report.

- [ ] Verify 360px and 375px mobile layouts.
- [ ] Verify 768px tablet and 1024px wide layouts.
- [ ] Check keyboard focus, accessible names, labels, contrast, reduced motion, and no horizontal overflow.
- [ ] Run `npm run lint`.
- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Report exact commands and results; do not infer success from a previous run.

### Task 6: Review and handoff

**Files:**
- GitHub PR description and review evidence.

**Interfaces:**
- Consumes: verified branch diff and test outputs.
- Produces: reviewable PR; merge/deploy remains a separate user-approved action.

- [ ] Request Superpowers code review.
- [ ] Resolve findings and rerun affected checks.
- [ ] Open a PR against `main`.
- [ ] Provide changed-file summary, test evidence, responsive evidence, and explicit out-of-scope confirmation.
- [ ] Wait for user authorization before merge or deployment.
