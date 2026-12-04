# GudangAI Production UI Integration Design

**Date:** 2026-12-05  
**Target:** `rudivirawan69-cell/gudangai-rudy-pwa`  
**Production:** `https://gudangai-rudy-pwa-69.rudivirawan69.workers.dev/`

## Intent

Integrate the four requested UI improvements into the existing React + Vite PWA and Cloudflare Worker deployment, without replacing the application shell or creating a parallel static HTML application.

## Goals

1. Back navigation from a non-dashboard screen returns to Beranda; leaving the app from Beranda requires an explicit confirmation with the action **“Ya, Keluar”**.
2. Replace the current bottom navigation and MoreSheet with one draggable MENU launcher and a responsive curved panel containing exactly nine existing destinations: Beranda, Stok, Input, PO, Agent Rubee AI, Riwayat, Sinkronisasi, Notifikasi, Pengaturan.
3. Apply the light login-card design while retaining `useAuth`, `login()`, `isSupabaseConfigured()`, `getSupabaseClient()`, Supabase password reset, session handling, and current credential configuration.
4. Retain and validate the existing Three.js warehouse selector, its WebGL/reduced-motion fallback, front/back labels, and `gudangai_active_warehouse_v1` selection contract. Do not add a second selector or duplicate warehouse state.
5. Deploy only through the canonical GitHub Actions Cloudflare production workflow after required checks pass.

## Non-goals

- No replacement of `index.html` with standalone HTML.
- No changes to Worker APIs, Wrangler routing, secrets, Supabase schema/credentials, Apps Script, spreadsheet contracts, transaction writes, PO logic, or offline queue.
- No change to warehouse identity/session keys or CV/PT isolation.
- No broad redesign of application pages outside the four requested improvements.

## Approaches considered

1. **Standalone HTML replacement:** rejected because it bypasses React state, Supabase Auth, route/page components, and existing PWA queue behavior.
2. **Rewrite the application shell:** rejected because it expands regression risk and is unnecessary; the existing shell already owns the nine destinations.
3. **Incremental React integration (selected):** change the existing shell and components in isolated pull requests, reuse current state and auth APIs, and keep the production Worker as the only deployment target.

## Existing implementation findings

- `src/warehouse/WarehouseSelector.jsx` already renders `Warehouse3DScene` for both warehouse choices and falls back to SVG when 3D is unsuitable.
- `src/warehouse/Warehouse3DScene.jsx` loads Three.js dynamically from CDN; the package does not need a second Three.js dependency.
- `src/App.jsx` already maps all nine destinations, but currently splits them between `MAIN_TABS`, `MORE_TABS`, the bottom nav, and `MoreSheet`.
- `src/pages/LoginPage.jsx` on the current Back-Guard/Login branch uses the existing Supabase auth functions and introduces the light card styling.
- The current Back-Guard draft uses a double-back toast. That does not satisfy the explicit confirmation requirement; it must be replaced with a real confirmation dialog and a deliberate confirmation callback.

## Architecture and integration decisions

- Keep the application shell, page IDs, page components, and `goTab` navigation contract.
- Implement the curved navigation as a focused React component and stylesheet. The launcher must be keyboard accessible, touch friendly, draggable without blocking menu-item selection, and automatically close after a destination is selected.
- Render all nine existing page IDs through the current switch; only the navigation presentation changes.
- Keep the back guard in a small utility. The root dialog receives a one-shot `confirmExit` callback; cancel keeps the user inside the app. Confirm disarms the guard before asking browser history to leave. Browser/PWA platforms do not expose a reliable programmatic “close installed app” API, so actual app termination remains browser-controlled.
- Preserve the current Supabase auth provider and configuration. Never place credentials in source files or commit placeholders as runtime credentials.
- Preserve the existing warehouse selector and session key. Test front/back selection and fallback behavior rather than rewriting the scene.

## Safety and rollback

- Work on feature branches and reviewable PRs; never edit `main` directly.
- Keep back/login, curved navigation, and warehouse validation in separable commits/PRs where possible.
- Require build, lint, application regression, Agent Worker, Apps Script contracts, all-theme responsive smoke tests, and targeted interaction tests before merge.
- Production deployment occurs only from the canonical workflow after merge. Verify Worker health, app shell/assets, Agent health, Auth availability, and CORS.
- Roll back by reverting the feature commit/PR merge; do not alter data or backend state.
