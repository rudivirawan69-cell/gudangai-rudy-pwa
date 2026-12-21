# Task 1 — Baseline inventory and visual-risk audit

**Branch:** `uiux/system-wide-visual-refresh-2026-12-21`  
**Design spec:** `docs/superpowers/specs/2026-12-21-gudangai-visual-system-design.md`  
**Plan:** `docs/superpowers/plans/2026-12-21-gudangai-visual-system-refresh.md`  
**Audit date:** 2026-12-21

## Scope and execution status

This is a read-only source inventory. No application source, tests, workflow, deployment configuration, operational code, or runtime behavior was changed.

The GitHub repository connector can read and commit repository files but does not provide a checked-out shell/runtime for `npm test`, `npm run lint`, `npm run build`, Playwright browser execution, screenshot capture, or browser console inspection. The available Actions interface can inspect runs and jobs but does not expose a workflow-dispatch operation. The audited design-document commit had no associated push workflow run. Therefore the executable test baseline and screenshot baseline remain **NOT RUN**, not passed. Task 1 remains open until a supported CI/browser runner can execute these checks.

## Confirmed source inventory

### CSS import order

`src/css-theme-imports.css` currently imports a long historical cascade. The final three imports are:

1. `src/uiux-design-system-2026.css`
2. `src/uiux-unified-3modes-2026.css`
3. `src/uiux-theme-authority-2026.css`

This is the reverse of the newly approved desired authority sequence. The required target order for the eventual consolidated entry point is:

1. foundation and shared geometry tokens;
2. `src/uiux-theme-authority-2026.css` — **canonical theme/token authority slot**;
3. shared surface recipes;
4. page composition styles.

The authority stylesheet must be loaded before shared surfaces so surfaces consume theme tokens rather than overriding token authority. Page-specific composition follows shared surfaces. No import order was changed in Task 1.

### Initial CSS hygiene measurements

The following are source-level counts from the inspected files, not proof of selector conflicts or a build result. Selector count is a rough count of opening-brace blocks; color count includes literal hex/RGB/HSL occurrences.

| File | Lines | `!important` occurrences | Selector blocks |
|---|---:|---:|---:|
| `src/index.css` | 1,262 | 120 | 469 |
| `src/theme-tokens.css` | 181 | 1 | 29 |
| `src/uiux-theme-authority-2026.css` | 905 | 344 | 153 |
| `src/uiux-design-system-2026.css` | 474 | 84 | 78 |
| `src/uiux-unified-3modes-2026.css` | 315 | 177 | 83 |
| `src/ui-contrast-3d.css` | 75 | 204 | 74 |
| `src/ui-3d-glass-fix.css` | 240 | 115 | 40 |
| `src/ui-3d-soft-balance.css` | 313 | 134 | 49 |
| `src/uiux-page-system-2026.css` | 873 | 348 | 315 |
| `src/ui-human-operator-refinement.css` | 803 | 204 | 133 |
| `src/ui-input-transaction-cards.css` | 204 | 61 | 57 |
| `src/po-page-polish.css` | 145 | 67 | 42 |
| `src/theme-enterprise-overrides.css` | 269 | 65 | 39 |
| `src/ui-theme-regression-fix.css` | 263 | 48 | 40 |
| `src/theme-n-arctic-replacement.css` | 260 | 73 | 36 |
| `src/theme-s-skeuomorphism.css` | 113 | 29 | 22 |

These counts confirm a substantial legacy override burden. In particular, the current token authority itself contains many `!important` declarations; it must be refactored, not treated as a clean authority layer. No declaration is removed based on counts alone.

### Login / Rubee 69

- `src/pages/login/login-robot.css`: 110 lines; one `!important`; 33 selector blocks.
- `src/pages/login/LoginRobot3D.jsx`: 474 lines.
- The stage has multiple sizing rules in the existing stylesheet; the responsive stage contract requires parent/child measurement in a browser before changing dimensions.
- JSX includes the SVG fallback identified by `data-testid="login-robot-fallback"`. Preserve this test identifier and all existing test/accessibility/interaction contracts.
- No animation loop, audio callback, state source, resource disposal, or WebGL behavior was changed.

### Theme IDs and persisted values

The audited theme sources use underscore IDs: `soft_light`, `deep_ocean`, and `graphite_titanium`. These values must remain unchanged to avoid breaking current theme preference behavior. The approved design’s human-facing theme names do not authorize changing stored identifiers.

## Gudang Belakang isolation boundary

Confirmed entry point: `src/warehouse/BackWarehouseApp.jsx` imports its own stylesheet, `src/warehouse/back-warehouse.css`, directly. The Back Warehouse root uses the `.back-app` class. The stylesheet is currently a separate 251-line file with 4 `!important` occurrences and a substantial set of hardcoded visual values.

**Binding selector boundary for all future visual work:**

- Every Back Warehouse visual rule must be scoped to `.back-app` or a descendant of `.back-app`.
- State selectors must remain descendants, e.g. `.back-app .back-tabs button.active`; do not create unscoped shared selectors for `.back-tabs`, `.back-panel`, `.back-metric`, `.back-stock-row`, or similarly named Back Warehouse classes.
- Do not use `:root`, `html[data-theme="..."]`, `body[data-theme="..."]`, or generic global element selectors to assign Back Warehouse-specific palette, radius, shadow, padding, or typography.
- Do not allow a global theme token declaration to reset or overwrite a Back Warehouse local token namespace. If Back Warehouse later consumes shared theme semantics, map them through variables declared on `.back-app` itself, without changing the global theme preference or its storage.
- If theme variants are added to Back Warehouse, scope them beneath `.back-app` and only use an attribute/class proven to exist in its rendered DOM; do not assume it has a theme attribute.
- Do not change its import boundary, data adapters, transaction UI behavior, API, state, or warehouse isolation.

This boundary is mandatory to prevent global theme-token refactoring from unintentionally restyling or merging the Back Warehouse surface.

## Semantic and test-contract preservation

For all future page markup tasks (Beranda, Stok, Input, PO, Riwayat, Agent AI, Pengaturan, Sync, Notifications, mutation history):

- Preserve every existing `data-testid`, `aria-label`, `role`, and `id` attribute.
- Preserve all existing visible button/action text exactly.
- Preserve existing accessible names and semantic relationships; a purely visual wrapper must not replace or detach a label/control relationship.
- Before and after markup edits, compare the page’s attribute/text inventory. Any required exception must be surfaced for approval rather than silently changed.

## Test baseline and limitations

| Required baseline | Result |
|---|---|
| `npm test` | NOT RUN — no repository shell/runtime exposed |
| `npm run lint` | NOT RUN — no repository shell/runtime exposed |
| `npm run build` | NOT RUN — no repository shell/runtime exposed |
| `npm run test:e2e` | NOT RUN — no browser runner exposed |
| Browser screenshots / console errors | NOT RUN — no browser session exposed |
| GitHub Actions run for audited design commit | No associated push run returned |

Do not interpret NOT RUN as PASS. A CI-capable execution path is required before Task 1 can be marked complete and before source implementation starts.

## Decisions recorded for later tasks

1. **Authority order:** canonical token authority precedes shared surfaces; page styles follow shared surfaces.
2. **Markup contracts:** preserve all existing test/accessibility IDs, roles, labels, and action text.
3. **Back Warehouse:** `.back-app` is the mandatory selector boundary; no Back-specific palette or geometry tokens at global `:root`/html scope.
4. **Fallback visual verification:** Task 11 must explicitly inspect `soft_light` and `deep_ocean` with `backdrop-filter` disabled/unavailable, including readable contrast and unchanged layout geometry.

## Task 1 status

**Partial — source inventory completed; executable test/screenshot baseline blocked by unavailable runner.** No production or application source code changed.
