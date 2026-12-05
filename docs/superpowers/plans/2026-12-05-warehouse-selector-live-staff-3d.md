# Warehouse Selector Live Staff 3D — Implementation Plan

**Date:** 2026-12-05  
**Repository:** `rudivirawan69-cell/gudangai-rudy-pwa`  
**Branch:** `feat/warehouse-selector-live-staff-3d`

## Goal
Bring the warehouse selector in line with the supplied mobile reference and add visible, distinct animated operator activity to each existing Three.js warehouse scene.

## Scope
- `src/warehouse/WarehouseSelector.jsx`: remove redundant intro headline/paragraph and long card descriptions; retain the app mark and GUDANG69_PRODIS brand; show the warehouse title, full operational label immediately above a dedicated entry button.
- `src/warehouse/warehouse-selector.css`: cool blue/teal ambient background, accessible text contrast, enlarged brand mark, wider/taller illustration region, clean white cards, responsive mobile-first layout and separate front/back accents.
- `src/warehouse/Warehouse3DScene.jsx`: add three low-poly operators per scene with distinct looping movements. Front: walking/material handling, scanning, lifting. Back cold storage: stock placement, checking, moving cold-chain items. Reuse the current Three.js CDN and render loop.
- `src/warehouse/WarehouseSelector.test.jsx`: assert the new accessible structure, removal of redundant copy, and dedicated entry buttons.

## Approaches considered
1. Replace the scene with static images — rejected because it would not provide live motion or preserve drag interaction.
2. Add remote GLB character downloads — rejected for this iteration because it adds external asset, loading, and memory dependencies to a small PWA screen.
3. Build lightweight low-poly operators from existing Three.js primitives — selected because it reuses the existing renderer, avoids new dependencies, and keeps the experience self-contained after Three.js loads.

## Constraints / non-goals
- Preserve the existing front/back `onSelect` contract, session warehouse selection, Supabase login, WebGL fallback, reduced-motion fallback, and drag threshold / pointer capture safeguards.
- No Worker, Apps Script, Supabase schema, database, API, transaction, PO, sync, or deployment configuration changes.
- No external character assets or new runtime dependencies.
- Three-dimensional staff are decorative scene content, not real-time staff tracking or a representation of actual employees.

## Verification
- Targeted Vitest for WarehouseSelector.
- Full `npm test`, `npm run lint`, `npm run build`.
- GitHub Actions Playwright smoke tests across supported viewport widths and themes.
- Review final diff to ensure only the four scoped warehouse UI files changed.
- Production deployment only through the canonical `main` workflow after merge and green verification.
