# Agent Rubee Global Host Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mount exactly one persistent Rubee assistant host across all authenticated warehouse surfaces without changing the Worker or operational transaction paths.

**Architecture:** A `GlobalRubeeHost` is mounted once inside the authenticated `WarehouseGate` composition, above the warehouse selector and FRONT/BACK branches. It reuses the existing `RubeeMiniFab` and `AIAssistantPage`, receives an explicit nullable warehouse context, and owns overlay visibility and session cleanup.

**Tech Stack:** React 19, Vite, Vitest, React Testing Library, existing Supabase auth hook, existing Cloudflare Worker assistant API.

**Spec:** `docs/superpowers/specs/2026-12-30-rubee-global-host-design.md`

## Global Constraints

- Do not edit `Code.gs`, spreadsheet schemas, transaction APIs, stock, PO, Hold, or Mutasi behavior.
- Do not edit `worker.js`, Worker bindings/secrets, D1 schema, or remote D1 data in this phase.
- Do not deploy or merge to `main`.
- Login remains free of the mascot and assistant.
- Exactly one host is mounted after authentication, including the warehouse selector.
- Warehouse context is explicit: `FRONT`, `BACK`, or `null`; null must never fall through to FRONT.
- Reuse the existing Maskot 69 asset and theme tokens; do not add `!important`.
- Do not clear transaction drafts or sync queues during Rubee logout cleanup.

## Review Focus

- No active warehouse selected: opening Rubee must not trigger a FRONT read.
- Rapid FRONT↔BACK switch while a request is pending: the old request must not populate the new warehouse conversation.
- Logout during a pending request: UI state and speech resources must be cleaned without deleting D1 history.
- StrictMode mount/unmount: cleanup must not leave duplicate listeners or duplicate hosts.
- Existing AI tab entry: must open the global panel without mounting a second AIAssistantPage instance.

---

### Task 1: Global host shell and single-instance ownership

**Files:**
- Create: `src/components/GlobalRubeeHost.jsx`
- Create: `src/components/GlobalRubeeHost.test.jsx`
- Modify: `src/App.jsx`
- Modify: `src/warehouse/BackWarehouseApp.jsx`
- Modify: `src/components/RubeeMiniFab.jsx` only if its current interface cannot support controlled open state.

**Interfaces:**
- `GlobalRubeeHost({ warehouseId, onNavigate, userId, openRequest })`
  - `warehouseId`: `'FRONT' | 'BACK' | null`
  - `onNavigate`: callback passed to `AIAssistantPage` so navigation closes the overlay.
  - `userId`: authenticated Supabase user ID used to bind host lifecycle.
  - `openRequest`: optional boolean/event nonce or stable open callback controlled by `WarehouseGate`; implementation must choose one explicit, testable contract and keep it single-source.
- `WarehouseGate` creates the single open callback and passes it to the active branch. `AppShell.goTab('ai')` invokes that callback and remains on its current page; `BackWarehouseApp` FAB/menu action invokes the same callback. The host itself owns the actual panel open state.
- Host owns one open state and renders existing `AIAssistantPage` only while open.
- Warehouse selector state passes `null`; operational conversation is disabled until a warehouse is selected.

- [ ] **Step 1: Write failing component tests**
  - `renders one floating Rubee trigger for an authenticated host`
  - `does not mount the assistant panel until the trigger is activated`
  - `keeps the mascot visible but blocks operational chat when warehouseId is null`
  - `passes BACK context to the assistant when BACK is selected`
  - Assert observable DOM behavior and the exact warehouse prop at the assistant boundary using a focused module mock only if necessary.

- [ ] **Step 2: Run tests and verify RED**
  - Run: `npx vitest run src/components/GlobalRubeeHost.test.jsx`
  - Expected: FAIL because `GlobalRubeeHost` does not exist.

- [ ] **Step 3: Implement minimal host**
  - Create a single trigger and overlay using existing visual primitives.
  - Lazy-load the existing `AIAssistantPage` inside the overlay.
  - Pass only explicit `FRONT`/`BACK`; keep null state gated and never rely on the page's default warehouse.
  - Keep overlay semantics accessible (`role="dialog"`, labelled title, close control, focus-safe behavior).

- [ ] **Step 4: Run focused tests and verify GREEN**
  - Run: `npx vitest run src/components/GlobalRubeeHost.test.jsx`
  - Expected: all host tests pass.

- [ ] **Step 5: Commit**
  - Commit message: `feat(rubee): add authenticated global host`

### Task 2: Mount host once and remove branch-level duplicates

**Files:**
- Modify: `src/App.jsx`
- Modify: `src/warehouse/BackWarehouseApp.jsx`
- Modify: `src/pages/AIAssistantPage.jsx` only for a minimal explicit null-context guard or controlled panel close callback.
- Test: `src/App.test.jsx` or the existing App/WarehouseGate integration test location discovered during implementation.

**Interfaces:**
- `WarehouseGate` owns the host and passes the active warehouse derived from its own state.
- `WarehouseGate` also passes one `onOpenRubee` callback to `AppShell` and `BackWarehouseApp`.
- `AppShell.goTab('ai')` opens the global host without changing the active content tab or mounting a second `AIAssistantPage`.
- `BackWarehouseApp` calls `onOpenRubee` instead of maintaining `agentOpen` and a second assistant overlay.
- `AppShell` and `BackWarehouseApp` no longer mount their own `RubeeMiniFab`.
- Existing Back assistant open state is removed only after the global host is mounted and covered by tests.

- [ ] **Step 1: Add failing integration tests**
  - `shows no Rubee host on the login page`
  - `shows exactly one Rubee host after authentication on warehouse selection`
  - `keeps exactly one host in FRONT and BACK`
  - `switching warehouse closes the panel and updates the explicit context`

- [ ] **Step 2: Run tests and verify RED**
  - Run the focused App/WarehouseGate test file.
  - Expected: fail on absent global host or duplicate branch FAB.

- [ ] **Step 3: Mount one host in authenticated WarehouseGate**
  - Restructure authenticated branch composition so warehouse branch and host are siblings under one authenticated wrapper.
  - Preserve loading and unauthenticated returns.
  - Do not render host before `user` is truthy.

- [ ] **Step 4: Remove duplicate FAB ownership**
  - Remove FRONT and BACK branch FABs only after global host is present.
  - Route the existing AI menu action and Back assistant trigger to `onOpenRubee`.
  - Ensure the `ai` tab never renders its own `AIAssistantPage`; it opens the global host and leaves the current content tab intact.
  - Do not alter page content, data loaders, or transaction controls.

- [ ] **Step 5: Run focused tests and verify GREEN**
  - Run: `npx vitest run <focused App/WarehouseGate test file>`
  - Expected: all integration tests pass and exactly one host is rendered.

- [ ] **Step 6: Commit**
  - Commit message: `refactor(rubee): centralize host in WarehouseGate`

### Task 3: Session lifecycle and request isolation

**Files:**
- Create: `src/components/globalRubeeSession.js` if a focused lifecycle helper is needed.
- Create: `src/components/globalRubeeSession.test.js` if that helper is created.
- Modify: `src/components/GlobalRubeeHost.jsx`
- Modify: `src/pages/AIAssistantPage.jsx` only to accept an abort/lifecycle signal if required by the existing request controller.

**Interfaces:**
- Host lifecycle is keyed by authenticated `userId`.
- On logout or user ID change: close panel, abort assistant request, clear local conversation/snapshot state owned by the host, stop recognition, and cancel TTS.
- On warehouse change: close panel and invalidate the old warehouse request before using the new warehouse context.
- Do not delete server-side D1 conversation history.

- [ ] **Step 1: Write failing lifecycle tests**
  - `aborts a pending request when warehouse context changes`
  - `clears host-local state when user identity changes`
  - `does not clear unrelated transaction draft keys`

- [ ] **Step 2: Run tests and verify RED**
  - Run: `npx vitest run src/components/globalRubeeSession.test.js`
  - Expected: FAIL before lifecycle isolation exists.

- [ ] **Step 3: Implement scoped cleanup**
  - Abort only requests owned by the host.
  - Cancel the existing voice assistant's recognition and speech output through supported lifecycle methods; do not manipulate global speech APIs from unrelated pages.
  - Clear only keys explicitly owned by Rubee; do not clear all localStorage/sessionStorage.

- [ ] **Step 4: Run focused and full tests**
  - Run: `npx vitest run src/components/GlobalRubeeHost.test.jsx src/components/globalRubeeSession.test.js`
  - Run: `npm test`
  - Expected: focused tests and the full project test script pass.

- [ ] **Step 5: Commit**
  - Commit message: `fix(rubee): isolate warehouse and auth session lifecycle`

## Closing verification

- [ ] Run `npm run lint`.
- [ ] Run `npm test`.
- [ ] Run `npm run test:agent` to prove the existing read-only Worker/agent contract was not regressed.
- [ ] Run `npm run build`.
- [ ] Inspect the complete branch diff for accidental Code.gs, Worker, D1, transaction, secret, or deployment changes.
- [ ] Open a draft PR targeting `main`; do not merge or deploy.
