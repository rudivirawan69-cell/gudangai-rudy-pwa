# Warehouse Selector — UI/UX Design

**Status:** Visual concept prepared; awaiting design approval before product-code implementation  
**Date:** 2026-12-01  
**Product:** GUDANG69_PRODIS  
**Reference skill:** `.agents/skills/ui-ux-pro-max/SKILL.md` (repository main, reviewed 2026-12-01)  
**Workflow:** Superpowers brainstorming → design approval → writing plan → implementation

## Intent

Provide a clear, premium-looking entry point where an operator chooses Gudang Depan or Gudang Belakang. Each warehouse option should be recognizable at a glance through a distinct, consistent SVG/isometric illustration and a concise label. The selector must communicate that warehouse contexts remain separate.

## Approaches considered

1. **Shared selector with two distinct warehouse cards (chosen):** one consistent screen, separate visual identities and independent navigation destinations. Lowest cognitive load and best alignment with the approved shared design system.
2. Two separate launch screens: duplicates the selection experience and weakens the shared entry point.
3. Single generic warehouse icon with only text labels: simplest, but does not meet the visual recognition requirement.

## Proposed visual direction

- Premium enterprise warehouse SaaS aesthetic: clean light surface, deep navy typography, teal accent for Gudang Depan, blue accent for Gudang Belakang, restrained warm safety-yellow details.
- Use bespoke SVG or optimized WebP/AVIF illustrations, not emoji icons. Keep a consistent isometric/architectural illustration style, similar visual weight, shared scale, and clear silhouettes.
- Gudang Depan illustration: main receiving/loading warehouse facade, roller door, pallets and pallet jack; teal visual identity.
- Gudang Belakang illustration: cold-storage chamber, pallet racking and clearly recognizable snowflake/cold-room cue; blue visual identity.
- Each card is a single large tap target with title, short operational descriptor, illustration, and clear arrow/selection affordance.
- Include a concise privacy/context note: “Akses dan data setiap gudang tetap terpisah.”
- Responsive: stack cards vertically on narrow phones; side-by-side only when viewport allows sufficient width. Minimum 44×44px interactive target and at least 8px target spacing.
- Typography target 16px body; WCAG AA contrast; visible keyboard focus; reduced-motion support; no horizontal overflow.
- Use semantic tokens; do not alter existing Gudang Depan theme identifiers or theme behavior.

## Behavior and isolation constraints

- Selecting Gudang Depan navigates to the existing Front experience without changing its header or behavior.
- Selecting Gudang Belakang opens only a verified Back route/context. If the Back adapter is unavailable, show an honest unavailable/setup state; never fall back to Front data.
- Do not combine storage keys, caches, stock sources, transaction contexts, timestamps, Agent context, or sync queues.
- UI-only implementation must not change auth, API contracts, Worker, Apps Script Code.gs, spreadsheet IDs, sync semantics, or deployment workflows.
- No merge or deployment without explicit user authorization.

## UI UX Pro Max rules applied

- Use the installed repository skill at `.agents/skills/ui-ux-pro-max/SKILL.md`.
- Priorities: accessibility, touch interaction, responsive layout, consistent SVG icon language, semantic theme tokens, typography/contrast, purposeful motion, and truthful loading/empty/error states.
- No emoji as icons; use consistent SVG assets.
- Validate 360px, 375px, 768px, and 1024px layouts.
- Check all three existing Front themes for visual compatibility.

## Visual reference

A generated concept mockup was created in this conversation. It is a visual direction only, not a screenshot of the current PWA and not production code. The editable implementation must recreate the layout using project components and optimized SVG/image assets.

## Acceptance criteria

- Both warehouse choices are visually distinct yet clearly part of one product.
- Illustration family has consistent style, scale, and visual quality.
- Each option has accessible text, selected/focus/pressed states, and a full-card tap target.
- Navigation never crosses warehouse data boundaries.
- Back unavailability is shown honestly if the Back API is not verified.
- Existing Front header, themes, and flows remain intact.
- UI passes lint, tests, build, and responsive/accessibility checks before PR review.
