# GudangAI PWA Full UI/UX Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore consistent visual rendering, reliable login mascot loading, distinct theme identities, and responsive performance across the PWA.

**Architecture:** Retain React/Vite and existing theme IDs. Consolidate visual authority through semantic CSS tokens and focused component rules; preserve all business logic. Keep WebGL as progressive enhancement over the existing SVG mascot fallback.

**Tech Stack:** React 19, Vite 8, CSS, Vitest, Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-gudangai-full-uiux-design.md`

## Global Constraints
- No changes to Supabase Auth, Worker, APIs, Apps Script, database/schema, stock calculations, transaction/mutation logic, synchronization, or service-worker lifecycle.
- Preserve theme IDs `soft_light`, `deep_ocean`, and `graphite_titanium`.
- No merge to `main`, no Cloudflare binding/config changes, and no production deployment from this branch.
- Follow UI UX Pro Max guidance for accessibility, touch targets, responsive layout, motion, typography, and rendering performance.

## Review Focus
- Small-height Android viewport and virtual keyboard: login remains scrollable and controls reachable.
- WebGL missing, blocked, or context-lost: SVG mascot remains visible without a blank stage.
- Reduced-motion preference: no continuous mascot animation or expensive render loop.
- Long labels, large numbers, and wide tables: no page-level horizontal overflow or clipped controls.
- Theme switching while on nested pages: text, cards, controls, status colors, and focus rings remain legible.

---

### Task 1: Establish regression coverage for shared layout and themes

**Files:**
- Create: `tests/uiux-visual-contract.test.mjs`
- Modify: `src/uiux-theme-authority-2026.css` only after RED is observed.

- [ ] Write static contract tests for all three theme selectors, shared card surfaces, page overflow rules, safe-area/navigation spacing, and minimum interactive target rules.
- [ ] Run the targeted test and confirm it fails for a real missing/incorrect contract.
- [ ] Implement the smallest semantic CSS correction.
- [ ] Run targeted test, lint, and existing test suite.

### Task 2: Repair the canonical visual authority

**Files:**
- Modify: `src/index.css`
- Modify: `src/css-theme-imports.css`
- Modify: `src/uiux-theme-authority-2026.css`
- Modify: `src/uiux-unified-3modes-2026.css`
- Test: `tests/uiux-visual-contract.test.mjs`

- [ ] Add regression assertions for deterministic theme token ownership and independent card surfaces.
- [ ] Confirm RED.
- [ ] Remove conflicting root-level theme overrides and align global surfaces with semantic tokens.
- [ ] Preserve distinct depth/material treatment per mode; avoid flattening.
- [ ] Confirm GREEN and run lint/test/build.

### Task 3: Repair responsive page shells and card clipping

**Files:**
- Modify only page-shell/layout styles and components identified by the responsive audit.
- Test: `tests/uiux-responsive-layout.test.jsx` and Playwright viewport smoke coverage.

- [ ] Add failing tests for overflow, clipped fixed navigation, and missing reserved space at 360/390/430/768/1024/1440 widths.
- [ ] Confirm RED.
- [ ] Correct min-width, box-sizing, grid/flex shrink, scroll containers, sticky/fixed offsets, and safe-area padding at the owning layout boundary.
- [ ] Confirm GREEN and run lint/test/build plus browser smoke.

### Task 4: Stabilize first-load login mascot

**Files:**
- Modify: `src/pages/LoginPage.jsx`
- Modify: `src/pages/login-page.css`
- Modify: `src/pages/login/LoginRobot3D.jsx`
- Modify: `src/pages/login/login-robot.css`
- Test: `src/pages/login/LoginRobot3D.test.jsx` or existing equivalent.

- [ ] Add failing tests for first paint fallback, successful WebGL promotion, context loss, and reduced motion.
- [ ] Confirm RED.
- [ ] Keep the SVG visible until WebGL is confirmed; replace full-buffer synchronous `readPixels` with a bounded visibility probe or remove the probe if a reliable renderer state is sufficient.
- [ ] Ensure renderer cleanup, resize, and hidden-tab behavior are deterministic.
- [ ] Confirm GREEN and run login tests, lint, test, build, and browser smoke.

### Task 5: Full visual and performance verification

**Files:**
- Update/add: `tests/e2e/uiux-visual-regression.spec.js`
- Update docs with verified coverage.

- [ ] Run all three themes against the required viewport matrix.
- [ ] Verify login, warehouse selector, dashboard, stock, input, PO, history, sync, notifications, settings, and Agent navigation.
- [ ] Verify keyboard focus, contrast, reduced motion, no page-level horizontal overflow, and no content hidden behind navigation.
- [ ] Run `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e`.
- [ ] Report any unavailable browser/runtime verification honestly; do not merge or deploy without complete green evidence.
