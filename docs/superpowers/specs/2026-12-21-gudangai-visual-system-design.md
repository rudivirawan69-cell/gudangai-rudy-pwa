# GudangAI-69 System-Wide Visual Refresh — Design

**Status:** Proposed for user approval  
**Date:** 2026-12-21  
**Approach selected:** A — Central design system with page-by-page visual refinement

## Intent

Rebuild the visual composition, layout, card geometry, spacing, responsive sizing, and motion language across GudangAI-69 so every page feels deliberate, readable, and consistent. The three existing theme modes must have distinct material and motion identities. Improve the login Rubee 69 mascot presentation and animation without changing application behavior.

## Goals

- Establish one authoritative visual token and component-surface system for page gutters, spacing, card radius, padding, borders, elevation, typography, and motion.
- Refine page-specific composition for Login, Beranda, Stok, Input, PO, Riwayat, Agent AI, Pengaturan, and other existing operator screens.
- Give each theme a distinct effect system:
  - **Soft Light:** Soft Clay dominant; Neumorphism and Frosted Glass as supporting treatments. Bright, tactile, rounded, calm surfaces.
  - **Deep Ocean:** Layered 3D Depth dominant; Neon Edge and Frosted Glass as supporting treatments. Dark floating panels, controlled cyan edge lighting, clear depth hierarchy.
  - **Graphite Titanium:** Skeuomorphic Metal dominant; Layered 3D Depth and restrained Neumorphism as supporting treatments. Industrial graphite panels, precise metallic contours, restrained titanium/champagne accents.
- Preserve the current theme identifiers and user theme preference behavior.
- Improve Rubee 69's visual polish, framing, idle motion, blink, speech response, lighting, and responsive fit while retaining WebGL fallback and reduced-motion support.
- Prevent missing card surfaces, overlap, horizontal overflow, clipped content, and layout collapse at mobile, tablet, and desktop sizes.
- Keep visual effects performant on ordinary mobile devices.

## Non-goals

- No changes to authentication, authorization, route behavior, warehouse switching, transaction rules, stock calculations, PO calculations, data adapters, API contracts, sync queue, storage semantics, database, Cloudflare Worker, Apps Script, spreadsheet, or deployment workflow.
- No new runtime dependency unless a verified visual requirement cannot be met with the existing stack; default is no dependency addition.
- No redesign of business information architecture or navigation behavior.
- No changes to the protected global app header in this visual-only scope.
- No production deployment or merge as part of this work.

## Approaches considered

1. **Central design system + page-by-page refinement (selected):** define canonical visual tokens and reusable surface recipes, then tune each page using its actual content density and interaction needs. This reduces CSS cascade conflicts while allowing each page a suitable layout.
2. **Independent page redesigns:** gives maximum local freedom but risks inconsistent card sizing, spacing, and theme behavior across pages.
3. **Broad global CSS override:** fastest initial change but most likely to repeat the current cascade-overwrite problem and cause regressions.

Approach 1 was selected because the repository currently imports many historical CSS layers and has a final theme authority. A controlled canonical layer plus targeted page refinements is safer than another broad override.

## Current-state evidence

- `src/css-theme-imports.css` imports a long sequence of legacy and newer visual stylesheets; three canonical theme stylesheets are loaded at the end. This makes cascade ownership a central risk.
- `src/index.css` defines shared page/card defaults and responsive rules, while theme authority later overrides shared surfaces. Some global sizing/overflow rules need validation against real page containers before modification.
- `src/uiux-design-system-2026.css`, `src/uiux-unified-3modes-2026.css`, and `src/uiux-theme-authority-2026.css` each participate in theme definitions or surface styling. Their overlapping token ownership must be consolidated carefully without changing theme IDs.
- `src/pages/login/login-robot.css` initially gives the mascot stage a clamped height, then later overrides it to `height:100%` and `min-height:0`. The parent login visual wrapper currently provides a minimum height but no explicit height, so this relationship requires measured responsive validation.
- `src/pages/login/LoginRobot3D.jsx` builds the mascot with Three.js and includes a fallback path. Preserve both paths and inspect the complete render loop/resource cleanup before optimizing animation.

## Design system

### Shared geometry and layout

- Use a consistent page gutter that adapts to viewport width and safe areas.
- Use a small, explicit spacing scale for section gaps, card padding, and control gaps.
- Cards use content-driven height; avoid fixed heights where text, data, or form content can vary.
- Define a small set of card sizes/roles (hero/summary, standard panel, compact metric, list row) rather than styling every card identically.
- Use responsive grids that collapse before content becomes cramped; preserve readable metric labels and prevent action controls from wrapping unpredictably.
- Use consistent border, radius, focus, and pressed states, but allow theme-specific surface materials and elevation.
- Do not use clipping/overflow hidden on containers that must display focus rings, popovers, menus, or mascot canvas overflow.
- Tables may scroll within their own region on narrow screens; the page itself must not gain accidental horizontal overflow.

### Theme material recipes

- **Soft Light:** soft raised clay surfaces with subtle inset/outset shading; frosted-glass only on selected overlays/navigation-like surfaces; avoid excessive blur and low-contrast white-on-white cards.
- **Deep Ocean:** clear foreground/background layer separation; 3D elevation and restrained cyan edge glow for active/important panels; frosted glass only where transparency improves hierarchy; avoid neon on every border.
- **Graphite Titanium:** metallic panel treatment through gradients, fine highlights, restrained borders, and directional shadows; use skeuomorphic controls selectively; avoid heavy textures that reduce text/data legibility.
- Semantic stock/PO status colors remain consistent across all three themes and must not be replaced by decorative theme accents.

### Motion and mascot

- Use short, purposeful page/card transitions and tactile press feedback; no continuous motion on ordinary data cards.
- Respect `prefers-reduced-motion` for all newly introduced motion.
- Rubee 69 keeps WebGL/Three.js where supported and a stable SVG fallback otherwise.
- Mascot framing must reserve a measurable responsive area so canvas dimensions never depend on an unconstrained 100%-height parent.
- Preserve pointer interaction and keyboard focus behavior; avoid pointer capture or animation blocking login controls.
- Inspect animation scheduling, WebGL context-loss handling, pixel-readback work, and GPU resource disposal before any optimization. No optimization is approved solely from an unverified suspicion.

## Page scope and visual outcomes

- **Login:** balanced mascot-to-form composition, stable mascot frame, no overlap with login form, refined 3D idle/speaking/lighting states.
- **Beranda:** clear section hierarchy, readable stock summaries, balanced CV/PT comparison, distinct PO summary and action cards.
- **Stok:** consistent item-card anatomy, legible quantities/status, responsive filters and detail sheet.
- **Input:** clear form grouping, consistent field/control sizing, stable transaction cards and action hierarchy.
- **PO:** readable status summary, item cards, and date/arrival information without nested/overlapping card surfaces.
- **Riwayat:** compact but readable transaction rows/cards, filters and detail views.
- **Agent AI:** clear conversation hierarchy, message spacing, Rubee avatar/panel balance, and responsive composer.
- **Pengaturan and remaining screens:** consistent panels, controls, theme preview, and page gutters.
- **Gudang Belakang:** preserve its data, storage, theme preference, and transaction-context isolation. Visual changes must not couple its operational state to Gudang Depan.

## Constraints and acceptance criteria

- Only visual CSS/layout/animation presentation changes and visual-only tests are in scope.
- Existing theme identifiers remain `soft_light`, `deep_ocean`, and `graphite_titanium`.
- No change to auth, route, API, state/data calculations, storage keys, sync, Worker, Apps Script, database, or spreadsheet.
- Verify at 360, 375, 430, 768, 1024 px and a desktop viewport.
- All scoped pages must render without missing surfaces, unintended overlap, clipped primary content, or page-level horizontal overflow.
- Card content remains readable and content-driven; buttons/inputs remain usable with touch.
- Rubee renders either the 3D canvas or fallback without collapsing the reserved visual area; reduced-motion mode remains functional.
- Run the relevant existing unit/component tests, lint, production build, and available Playwright/browser checks. Report pre-existing failures separately; do not hide or rewrite unrelated tests.
- Review the diff to confirm only approved presentation files/tests/docs changed.
- Work on a feature branch and PR; do not merge or deploy without separate explicit approval.

## Open implementation decisions

The exact CSS files/components to change will be finalized after mapping each page's current markup and style imports. Prefer adding or consolidating a small canonical visual layer over adding another uncontrolled override. Any need to edit a shared component outside presentation-only properties must be documented and proven not to affect behavior.
