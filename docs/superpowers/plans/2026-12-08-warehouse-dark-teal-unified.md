# Warehouse Dark Teal — Implementation Plan

**Date:** 2026-12-08  
**Repository:** `rudivirawan69-cell/gudangai-rudy-pwa`  
**Base:** `main`  
**Working branch:** `feat/warehouse-dark-teal-unified`

## Objective

Unify the warehouse selector and Gudang Belakang visual language with the latest LoginPage dark teal identity while keeping warehouse operations, API contracts, Supabase, Worker, Apps Script, and transaction behavior unchanged.

## Agreed visual direction

- Shared foundation: dark teal/navy page background, deep teal cards, clear light text, restrained cyan/teal highlights.
- Gudang Depan: emerald/teal accent with a warm-gold secondary accent.
- Gudang Belakang: ice-blue/cyan accent so the two warehouse destinations remain immediately distinguishable.
- Candidate tokens (verify against actual rendered surfaces before adoption):
  - page: `#06151B`
  - card: `#0B2028`
  - active surface: `#102B34`
  - primary text: `#F1FAF9`
  - secondary text: `#B5CDD0`
  - front accent: `#70E7D4`
  - front gold: `#F4C56A`
  - back accent: `#8BD8FF`
- CTA candidates: front `#0F766E` with white text (calculated contrast 5.47:1); back `#075985` with white text (calculated contrast 7.56:1). Confirm final values against rendered colors.
- All meaningful text and CTA states must meet WCAG AA contrast (4.5:1 for normal text); focus indicators must be obvious; interactive targets must be at least 48px.
- Keep the 3D art fully visible and avoid clipping, glare, excessive glow, or nested-card clutter.
- Support widths 320–1440px and the existing three application themes.

## Non-negotiable engineering constraints

1. `Warehouse3DScene.jsx` must use the same Three.js ESM version and loading pattern as `src/pages/login/LoginRobot3D.jsx` (merged PR #300): Three.js `0.185.1`, ESM module URL, and a shared cached loader. Do not introduce a second Three.js version or a different global/UMD dependency.
2. Add `prefers-reduced-motion` support. In reduced-motion mode, render a stable frame and allow explicit user interaction without continuous animation.
3. Keep graceful non-WebGL / WebGL-context-loss fallback, following the quality and cleanup approach already present in `LoginRobot3D.jsx`.
4. Preserve drag/keyboard interaction and ensure RAF, observers, listeners, renderer, geometry, material, and texture resources are cleaned up.
5. Do not alter API/data behavior, Supabase, Worker, Apps Script, authentication, or transaction flows.
6. Do not start TDD or implementation until a real local checkout is available and baseline commands have actually been executed successfully. A GitHub-hosted branch is not a substitute for the required local checkout and test evidence.

## Scope

- `src/three/loadThree.js` (new): shared dynamic ESM loader pinned to Three.js 0.185.1; cache the in-flight/success promise; reset on load failure so a later attempt can retry.
- `src/three/loadThree.test.js` (new): verify shared promise/cache behavior, rejection reset/retry, and server-side no-window behavior as appropriate for the test environment.
- `src/pages/login/LoginRobot3D.jsx`: replace its private loader with the shared loader without changing the Rubee scene, lamp, pointer, keyboard, fallback, or lifecycle behavior.
- `src/warehouse/Warehouse3DScene.jsx`: replace r128 UMD/global loading with the shared ESM loader; implement reduced motion, idle/focus/hover transitions, keyboard/touch accessibility, robust fallback, and deterministic cleanup.
- `src/warehouse/Warehouse3DScene.test.jsx` (new): test loader failure/fallback, reduced-motion behavior, lifecycle cleanup, and accessible interaction through controlled mocks.
- `src/warehouse/WarehouseSelector.jsx` and `src/warehouse/warehouse-selector.css`: implement the shared dark teal system, distinct front/back accents, accessible CTA/focus states, and responsive non-clipped art. Preserve existing card structure, button labels, and routing.
- `src/warehouse/BackWarehouseApp.jsx` and `src/warehouse/back-warehouse.css`: apply the back-warehouse dark teal/ice-blue visual treatment only. Preserve all API calls, state transitions, transaction validation, and data rendering.
- `src/warehouse/WarehouseSelector.test.jsx`: extend coverage for focus visibility hooks/classes, button target sizing hooks/classes, semantic distinction, and responsive-safe structure without weakening existing navigation assertions.

## Execution plan (TDD)

### Task 0 — Local checkout and baseline gate

From a local checkout:
1. Confirm repository root, clean/understood working tree, and current branch.
2. Fetch origin; switch to `main`; fast-forward from `origin/main`.
3. Create/switch to `feat/warehouse-dark-teal-unified`.
4. Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`.
5. Record exact command results. If any baseline command fails, stop and report the pre-existing failure before editing.

### Task 1 — Shared Three.js ESM loader

1. Add tests first for one shared import promise, successful module caching, rejection reset/retry, and SSR/no-window behavior.
2. Add the shared loader pinned to the exact `three@0.185.1/build/three.module.js` URL.
3. Update `LoginRobot3D.jsx` to consume the loader; preserve all current behavior.
4. Run focused loader/login tests and the full baseline suite.

### Task 2 — Warehouse 3D scene lifecycle and motion

1. Add failing tests for reduced motion, WebGL unavailable/context loss, load failure, interaction, and cleanup.
2. Convert the warehouse scene to the shared ESM loader; remove all r128 UMD/global references.
3. Implement smooth idle and focus/hover transitions while respecting reduced motion and visibility changes.
4. Preserve drag and keyboard rotation; add safe non-WebGL fallback; clean up all listeners and Three.js resources.
5. Run focused scene tests and full tests.

### Task 3 — Warehouse selector design and accessibility

1. Add/adjust tests for the two destinations, accessible labels, keyboard focus, and target-size class/structure.
2. Apply dark teal shared foundation; front emerald/teal + gold; back ice-blue/cyan.
3. Ensure CTA text contrast >=4.5:1, visible focus ring, and minimum 48px touch targets.
4. Verify 320, 360, 390, 768, 1024, and 1440px layouts; ensure 3D/SVG artwork is not clipped.

### Task 4 — Gudang Belakang visual integration

1. Keep changes strictly in presentation styles/markup.
2. Apply shared surfaces, typography, contrast, focus, and back-specific ice-blue/cyan accents.
3. Do not change API, data normalization, transaction, validation, or submission logic.
4. Run relevant UI tests and inspect diff for accidental operational changes.

### Task 5 — Full verification and handoff

1. Run `npm test`, `npm run lint`, `npm run build`, and `npm run test:agent`.
2. Run responsive/theme smoke checks across all relevant warehouse pages and document viewport/theme coverage.
3. Review the full diff for API/data changes, dependency duplication, contrast, focus, and touch targets.
4. Report exact test outputs and remaining limitations; only then prepare a PR. Do not merge/deploy without explicit authorization.

## Acceptance criteria

- One shared Three.js ESM loader; both Rubee and warehouse scenes use version 0.185.1.
- No r128 UMD/global Three.js usage remains in warehouse scene.
- Reduced motion disables continuous animation while retaining a stable render and explicit controls.
- WebGL/load failure displays a useful visual fallback without broken layout.
- No animation loop, event listener, observer, renderer, geometry, material, or texture leak after unmount/context loss.
- Warehouse cards remain semantically and visually distinct.
- CTA contrast >=4.5:1; visible keyboard focus; touch targets >=48px.
- Layout remains usable at 320–1440px and in all supported themes.
- No operational/data/API behavior changes.
- All required tests, lint, build, and agent tests pass.
