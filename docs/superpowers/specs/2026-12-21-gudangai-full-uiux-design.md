# GudangAI PWA — Full UI/UX Reliability Design

Date: 2026-12-21

## Intent
Repair the production PWA's visual reliability across login, warehouse selection, operational pages, dashboards, and navigation. The goal is a clear, premium, fast, responsive operator interface without changing operational behavior.

## Goals
- Restore missing/invisible card surfaces and remove accidental nested/stacked surfaces.
- Prevent page clipping, horizontal overflow, content hidden behind sticky/fixed navigation, and mobile safe-area collisions.
- Make the login mascot render deterministically on first load with a graceful low-cost fallback.
- Give the three existing modes distinct visual personalities while preserving their stored IDs and user preferences:
  - `soft_light`: Blue Pro Glass — light crystal surfaces, blue accents, layered depth.
  - `deep_ocean`: Navy Blue & White — dark navy, cool white/ice-blue contrast, focused operational hierarchy.
  - `graphite_titanium`: Black & Gold — graphite industrial surfaces, restrained metallic accents, premium depth.
- Improve rendering stability, animation cost, accessibility, and responsive behavior.

## Non-goals / protected behavior
- No changes to Supabase Auth, Worker, API contracts, Apps Script, D1/Supabase schema, stock calculations, transaction/mutation behavior, sync queues, routing semantics, or service-worker lifecycle.
- No changes to Cloudflare bindings, secrets, deployment workflows, or production configuration.
- No direct merge to `main` and no production deployment in this change branch.

## Existing findings
- `src/main.jsx` loads a long sequence of legacy and authority CSS layers; cascade conflicts are a likely source of inconsistent surfaces.
- `src/index.css` defines global hard-coded white card styles alongside semantic theme variables.
- `src/uiux-design-system-2026.css`, `src/uiux-unified-3modes-2026.css`, and `src/uiux-theme-authority-2026.css` each define overlapping theme/surface rules. The unified stylesheet's `:root` selector can override the soft-light mode's base values before the final authority layer.
- Login uses a lazy-loaded Three.js mascot with SVG fallback. The WebGL path performs a synchronous full drawing-buffer readback to determine whether a frame is visible; this is an avoidable first-load/main-thread cost.
- Login's parent visual stage reserves a fixed minimum height while the mascot canvas has its own sizing rules; these constraints need one consistent responsive sizing contract.

## Design approach
Use one canonical semantic token and component authority, preserving the current React/Vite structure and theme IDs. Keep theme-specific surfaces and depth distinct rather than flattening all cards into a generic style. Make page shells scroll-safe and reserve space for fixed navigation. Keep Three.js progressive enhancement: SVG remains visible until a valid WebGL frame is confirmed, with reduced-motion and context-loss fallback.

## Validation
Test 360, 390, 430, 768, 1024, and 1440 CSS-pixel widths; short mobile heights; all three themes; login first paint, WebGL unavailable/context loss, reduced motion, sticky header, desktop sidebar, bottom navigation, forms, cards, tables, and long content. Run lint, unit tests, build, and Playwright smoke tests. Check WCAG AA text contrast, keyboard focus, 44px touch targets, and no horizontal page overflow.
