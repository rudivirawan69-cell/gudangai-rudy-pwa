# Warehouse Selector and Context-Aware Headers — UI/UX Design

**Status:** Approved visual direction; header-context extension approved 2026-12-01  
**Date:** 2026-12-01  
**Product:** GUDANG69_PRODIS  
**Reference skill:** `.agents/skills/ui-ux-pro-max/SKILL.md` in repository main  
**Workflow:** Superpowers brainstorming → approved design → implementation plan → implementation

## Intent

Create a premium, clear entry point where an operator chooses Gudang Depan or Gudang Belakang, then make the active warehouse and current page unmistakable through context-aware headers. The visual system is shared; operational contexts remain isolated.

## Approaches considered

1. **Shared selector with two distinct warehouse cards and context-aware headers (chosen):** one selection screen, two recognizable visual identities, and a header variant driven by active warehouse + current page. This minimizes cognitive load while keeping location clear.
2. Two independent launch screens and duplicated header systems: greater duplication and inconsistent maintenance.
3. One generic header for all pages: simplest but does not clearly distinguish warehouse context and active page.

## Visual direction

- Premium enterprise warehouse SaaS aesthetic: clean light surface, deep navy typography, teal accent for Gudang Depan, blue accent for Gudang Belakang, restrained safety-yellow details.
- Use bespoke SVG or optimized WebP/AVIF illustrations, not emoji icons. Keep one consistent isometric/architectural illustration family, visual weight, and scale.
- Gudang Depan illustration: main receiving/loading warehouse facade, roller door, pallets and pallet jack; teal identity.
- Gudang Belakang illustration: cold-storage chamber, pallet racking, and recognizable cold-room/snowflake cue; blue identity.
- Each selector card is a single large tap target with title, concise operational descriptor, illustration, and arrow/selection affordance.
- Footer note: “Akses dan data setiap gudang tetap terpisah.”
- Mobile-first: stack cards vertically on narrow screens; use side-by-side cards only when sufficient width exists.
- Minimum 44×44px interactive targets, 8px+ spacing, 16px body text target, WCAG AA contrast, visible focus, reduced motion, no horizontal overflow.
- Use semantic tokens and the existing Front theme identifiers; no theme migration.

## Header behavior — explicit requirement

The header is context-aware and must adapt to both the selected warehouse and the active page.

1. **Warehouse selector:** neutral product header with GUDANG69_PRODIS identity; it must not imply that either warehouse is active before selection.
2. **Gudang Depan:** retain the existing Front header layout, identity, profile, spreadsheet sync status, notifications, and refresh behavior. The existing Front header must not be visually or functionally regressed.
3. **Gudang Belakang:** use a distinct Back header variant with Back identity and blue visual accent. Display Back connection/timestamp indicators only when supported by verified Back source data; never reuse Front status.
4. **Page-specific header content:** page title and relevant page actions adapt to the active page (Beranda, Stok, Input, PO, Agent, Riwayat, Sinkronisasi, Pengaturan, etc.) while the warehouse identity remains persistently visible.
5. Back button/navigation behavior must remain predictable; header actions must be relevant to the current page and must not cross warehouse contexts.
6. Do not use a single shared status source or storage key to populate both headers. Shared components may be reused, but data and state providers remain separate.

## Behavior and isolation constraints

- Selecting Gudang Depan enters the existing Front experience.
- Selecting Gudang Belakang enters only a verified Back route/context. If its adapter is unavailable, show an honest unavailable/setup state; never fall back to Front data.
- Keep stock sources, storage/cache namespaces, theme state, transactions, timestamps, Agent context, and sync queues independent.
- UI-only work must not change authentication, API contracts, Cloudflare Worker, Apps Script Code.gs, spreadsheet IDs, transaction semantics, sync queue behavior, or deployment workflows.
- Do not merge or deploy without explicit user authorization.

## UI UX Pro Max rules applied

- Use the installed project skill at `.agents/skills/ui-ux-pro-max/SKILL.md`.
- Accessibility: contrast 4.5:1 for normal text, visible keyboard focus, semantic labels, selected/expanded states, and color plus text/icon.
- Touch interaction: at least 44×44px controls and 8px spacing.
- Performance: reserve image aspect ratio, use optimized/lazy-loaded imagery where appropriate.
- Style: one consistent SVG icon family; no emoji icons; semantic theme tokens.
- Responsive: validate 360px, 375px, 768px, and 1024px.
- Check the three existing Front themes without changing their identifiers or behavior.

## Visual reference

The generated warehouse-selector mockup in this conversation is the visual direction only, not a screenshot of the current PWA and not production code. Recreate it using project components and optimized SVG/image assets.

## Acceptance criteria

- Gudang Depan and Gudang Belakang are visually distinct but clearly belong to one product.
- Illustrations use one consistent style and visual scale.
- Selector cards are accessible, keyboard operable, and have clear pressed/focus states.
- Header changes correctly for selector, active warehouse, and active page.
- Existing Front header and all Front flows remain behavior-compatible.
- Back header never displays Front data, connection status, or timestamps.
- Back unavailable state is honest if its API adapter is not verified.
- No warehouse data, storage, transaction, theme, or sync leakage.
- Lint, tests, build, responsive, and accessibility checks pass before PR review.
