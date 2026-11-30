# Warehouse Selector and Context-Aware Headers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a polished warehouse selector and context-aware headers for Gudang Depan and Gudang Belakang.

**Architecture:** Add a selector shell before the authenticated warehouse app, then resolve the active warehouse context explicitly. Keep the current Front header and its source/status behavior intact; add a separate Back header that reads only verified Back state. Header title/actions are derived from the active page, while warehouse identity remains visible.

**Tech Stack:** React 19, Vite, Tailwind/CSS already in repository, lucide-react, Vitest, oxlint, UI UX Pro Max, Superpowers.

**Spec:** `docs/superpowers/specs/2026-12-01-warehouse-selector-design.md`

## Global Constraints

- Preserve the current Front header layout and behavior.
- Selector header is neutral; Front and Back have visibly distinct identities.
- Page title and actions adapt to the active page.
- Keep Front and Back data, status, storage/cache, themes, transactions, and sync state isolated.
- Never show Front data or connection/timestamp status in Back.
- If Back adapter/route is absent, show a truthful unavailable state; do not fake a working warehouse.
- Preserve existing three Front theme identifiers and behavior.
- Do not change auth, API contracts, Worker, Code.gs, spreadsheet IDs, sync semantics, or deployment workflows.
- Validate 360px, 375px, 768px, and 1024px; run lint, tests, and build.
- No merge or deploy without explicit user approval.

## Review Focus

- No warehouse selected: selector remains neutral and does not start either warehouse's data polling.
- Front selected: existing header and its sync status remain byte-for-byte/behaviorally unchanged where practical.
- Back selected without verified adapter: Back header shows unavailable state, never Front connection state.
- Page changes: title/action changes without losing active warehouse identity.
- Browser refresh/deep link: active context is restored only through a deliberate, validated route/context mechanism.

---

### Task 1: Trace current app shell and define selector entry

**Files:**
- Inspect `src/App.jsx`, `src/main.jsx`, `src/hooks/useAuth`, `src/hooks/useTheme`, current route/navigation tests.
- Create `src/warehouse/warehouseContext.js` only if no existing context mechanism is suitable.
- Create `src/warehouse/WarehouseSelector.jsx` and `src/warehouse/warehouse-selector.css`.
- Test: `src/warehouse/WarehouseSelector.test.jsx`.

**Interfaces:**
- Selector emits only a validated warehouse key: `front | back`.
- The app shell consumes selected warehouse; it must not call either warehouse data adapter until a context is selected.

- [ ] Add tests for two accessible selector options, descriptive labels, keyboard activation, and pressed/focus state.
- [ ] Add tests that no warehouse context is implicitly selected.
- [ ] Implement selector visuals with optimized SVG illustrations and responsive card layout.
- [ ] Verify 360px and 375px vertical stacking; 768px/1024px balanced layout.

### Task 2: Context-aware header model

**Files:**
- Modify `src/App.jsx` only after tracing current shell and tests.
- Create `src/warehouse/warehouseHeaderConfig.js` if the mapping is non-trivial.
- Test: `src/warehouse/warehouseHeaderConfig.test.js`.

**Interfaces:**
- Header configuration is a pure mapping from `{ warehouse: 'front'|'back', pageId: string }` to `{ warehouseLabel, pageTitle, accent, actions }`.
- Front header continues using its current user, connection, timestamp, notifications, and refresh props.
- Back header receives only Back-specific status props; absent adapter means unavailable/unknown state.

- [ ] Test header config for selector, Front, Back, and each supported page id.
- [ ] Test Back header cannot be populated from Front status props.
- [ ] Implement separate Front and Back header variants with shared low-level primitives only where safe.
- [ ] Add page-specific title/action mapping for Beranda, Stok, Input, PO, Agent, Riwayat, Sinkronisasi, and Pengaturan.

### Task 3: Warehouse navigation and safe fallback

**Files:**
- Modify `src/App.jsx` and selector/context tests.
- Add route/context tests in `src/warehouse/`.

**Interfaces:**
- Warehouse switch resets page selection to that warehouse's landing page.
- Back route is gated on verified Back adapter presence.
- Unsupported Back route renders explicit unavailable/setup view; no Front adapter fallback.

- [ ] Test switching Front → Back does not retain Front page state.
- [ ] Test Back without adapter displays unavailable and does not call Front API.
- [ ] Test refresh restores only a validated warehouse key and never defaults Back to Front data.
- [ ] Implement selector entry and warehouse-scoped navigation without altering transaction/API semantics.

### Task 4: Verification and review

**Files:**
- Tests and CSS changed by Tasks 1–3.

**Interfaces:**
- Consumes complete selector/header implementation.
- Produces verified branch and PR evidence.

- [ ] Run `npm run lint`.
- [ ] Run `npm test`.
- [ ] Run `npm run build`.
- [ ] Verify 360px, 375px, 768px, 1024px and all three Front themes.
- [ ] Verify Front header behavior and no Front/Back state leakage.
- [ ] Request a fresh Superpowers review and resolve findings.
- [ ] Open a PR against `main`; no merge/deploy without explicit user approval.
